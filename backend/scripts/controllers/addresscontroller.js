const db = require('../config/db');
const { PHONE_PATTERN, PINCODE_PATTERN } = require('../utils/validators');

// States and union territories of India (shown in the checkout "State" list)
const INDIAN_STATES = [
    'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
    'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa',
    'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
    'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
    'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
    'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'
];

const MAX_SAVED_ADDRESSES = 10;

exports.INDIAN_STATES = INDIAN_STATES;

const text = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

// Optional map position: both numbers, or neither
const readLocation = (body) => {
    const hasLat = body.latitude !== undefined && body.latitude !== null && body.latitude !== '';
    const hasLng = body.longitude !== undefined && body.longitude !== null && body.longitude !== '';
    if (!hasLat && !hasLng) return { latitude: null, longitude: null };

    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (!hasLat || !hasLng || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        return { error: 'The shared location is not valid. Please share it again or remove it' };
    }
    return { latitude: Number(latitude.toFixed(7)), longitude: Number(longitude.toFixed(7)) };
};

// Checks a delivery address sent by the website.
// Accepts "street" or (for older pages) "address" for the street / area line.
// Returns { address } with clean values, or { error } with a message for the customer.
exports.validateAddress = (body = {}) => {
    const address = {
        full_name: text(body.full_name ?? body.customer_name, 100),
        phone: text(body.phone, 20).replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, ''),
        house_no: text(body.house_no, 120),
        street: text(body.street ?? body.address, 255),
        landmark: text(body.landmark, 150) || null,
        city: text(body.city, 100),
        district: text(body.district, 100),
        state: text(body.state, 100),
        pincode: text(body.pincode, 10)
    };

    if (address.full_name.length < 2) return { error: 'Please enter the full name for delivery' };
    if (!PHONE_PATTERN.test(address.phone)) return { error: 'Please enter a valid 10-digit mobile number' };
    if (address.house_no.length < 1) return { error: 'Please enter the house / flat number and building' };
    if (address.street.length < 3) return { error: 'Please enter the street and area' };
    if (address.city.length < 2) return { error: 'Please enter your city or town' };
    if (address.district.length < 2) return { error: 'Please enter your district' };

    const state = INDIAN_STATES.find(s => s.toLowerCase() === address.state.toLowerCase());
    if (!state) return { error: 'Please choose your state' };
    address.state = state;

    if (!PINCODE_PATTERN.test(address.pincode)) return { error: 'Please enter a valid 6-digit PIN code' };

    const location = readLocation(body);
    if (location.error) return { error: location.error };

    return { address: { ...address, ...location } };
};


// -----------------------------------------------------
// GET /api/addresses   -> the logged-in customer's saved addresses (default first)
// -----------------------------------------------------
exports.getMyAddresses = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT id, full_name, phone, house_no, street, landmark, city, district, state,
                    pincode, latitude, longitude, is_default
             FROM addresses WHERE user_id = ?
             ORDER BY is_default DESC, COALESCE(updated_at, created_at) DESC`,
            [req.user.id]
        );
        res.status(200).json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not load your saved addresses' });
    }
};


// -----------------------------------------------------
// POST /api/addresses   { full_name, phone, house_no, street, ..., is_default }
// The first saved address becomes the default.
// -----------------------------------------------------
exports.createAddress = async (req, res) => {
    const { address, error } = exports.validateAddress(req.body);
    if (error) return res.status(400).json({ message: error });

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [[{ count }]] = await connection.query(
            'SELECT COUNT(*) AS count FROM addresses WHERE user_id = ? FOR UPDATE',
            [req.user.id]
        );
        if (count >= MAX_SAVED_ADDRESSES) {
            await connection.rollback();
            return res.status(400).json({ message: `You can save up to ${MAX_SAVED_ADDRESSES} addresses. Please delete one first` });
        }

        const makeDefault = count === 0 || Boolean((req.body || {}).is_default);
        if (makeDefault) {
            await connection.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
        }

        const [result] = await connection.query(
            `INSERT INTO addresses
             (user_id, full_name, phone, house_no, street, landmark, city, district, state,
              pincode, latitude, longitude, is_default)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [req.user.id, address.full_name, address.phone, address.house_no, address.street,
             address.landmark, address.city, address.district, address.state, address.pincode,
             address.latitude, address.longitude, makeDefault ? 1 : 0]
        );

        await connection.commit();
        res.status(201).json({ message: 'Address saved', id: result.insertId, ...address, is_default: makeDefault ? 1 : 0 });
    } catch (err) {
        await connection.rollback().catch(() => {});
        console.error(err);
        res.status(500).json({ message: 'Could not save the address' });
    } finally {
        connection.release();
    }
};


// -----------------------------------------------------
// PUT /api/addresses/:id   (only the owner)
// -----------------------------------------------------
exports.updateAddress = async (req, res) => {
    const { address, error } = exports.validateAddress(req.body);
    if (error) return res.status(400).json({ message: error });

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.query(
            'SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE',
            [req.params.id, req.user.id]
        );
        if (rows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: 'Address not found' });
        }

        const makeDefault = rows[0].is_default === 1 || Boolean((req.body || {}).is_default);
        if (makeDefault) {
            await connection.query('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
        }

        await connection.query(
            `UPDATE addresses
             SET full_name = ?, phone = ?, house_no = ?, street = ?, landmark = ?, city = ?,
                 district = ?, state = ?, pincode = ?, latitude = ?, longitude = ?, is_default = ?
             WHERE id = ?`,
            [address.full_name, address.phone, address.house_no, address.street, address.landmark,
             address.city, address.district, address.state, address.pincode,
             address.latitude, address.longitude, makeDefault ? 1 : 0, rows[0].id]
        );

        await connection.commit();
        res.status(200).json({ message: 'Address updated', id: rows[0].id, ...address, is_default: makeDefault ? 1 : 0 });
    } catch (err) {
        await connection.rollback().catch(() => {});
        console.error(err);
        res.status(500).json({ message: 'Could not update the address' });
    } finally {
        connection.release();
    }
};


// -----------------------------------------------------
// DELETE /api/addresses/:id   (only the owner)
// If the default address is deleted, the newest remaining one becomes the default.
// Past orders keep their own copy of the address, so they are not affected.
// -----------------------------------------------------
exports.deleteAddress = async (req, res) => {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.query(
            'SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE',
            [req.params.id, req.user.id]
        );
        if (rows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: 'Address not found' });
        }

        await connection.query('DELETE FROM addresses WHERE id = ?', [rows[0].id]);

        if (rows[0].is_default === 1) {
            await connection.query(
                `UPDATE addresses SET is_default = 1
                 WHERE user_id = ? ORDER BY COALESCE(updated_at, created_at) DESC LIMIT 1`,
                [req.user.id]
            );
        }

        await connection.commit();
        res.status(200).json({ message: 'Address deleted' });
    } catch (err) {
        await connection.rollback().catch(() => {});
        console.error(err);
        res.status(500).json({ message: 'Could not delete the address' });
    } finally {
        connection.release();
    }
};
