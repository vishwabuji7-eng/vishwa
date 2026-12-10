const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { EMAIL_PATTERN, PHONE_PATTERN } = require('../utils/validators');

const createToken = (user) =>
    jwt.sign(
        { id: user.id, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );

// Never send the password hash to the browser
const publicUser = (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role
});


// -----------------------------------------------------
// POST /api/auth/register   { name, email, password, phone? }
// -----------------------------------------------------
exports.register = async (req, res) => {
    try {
        const body = req.body || {};
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const phone = String(body.phone || '').trim();

        if (name.length < 2) {
            return res.status(400).json({ message: 'Please enter your full name' });
        }
        if (!EMAIL_PATTERN.test(email)) {
            return res.status(400).json({ message: 'Please enter a valid email address' });
        }
        if (password.length < 6) {
            return res.status(400).json({ message: 'Password must be at least 6 characters' });
        }
        if (phone && !PHONE_PATTERN.test(phone)) {
            return res.status(400).json({ message: 'Please enter a valid 10-digit mobile number' });
        }

        const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(409).json({ message: 'An account with this email already exists' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        // New accounts are always customers. Admins are created with scripts/createAdmin.js
        const [result] = await db.query(
            'INSERT INTO users (name, email, password, phone, role) VALUES (?, ?, ?, ?, ?)',
            [name, email, hashedPassword, phone || null, 'customer']
        );

        const user = { id: result.insertId, name, email, phone: phone || null, role: 'customer' };

        res.status(201).json({
            message: 'Account created successfully',
            token: createToken(user),
            user: publicUser(user)
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Registration failed. Please try again' });
    }
};


// -----------------------------------------------------
// POST /api/auth/login   { email, password }
// -----------------------------------------------------
exports.login = async (req, res) => {
    try {
        const body = req.body || {};
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');

        if (!email || !password) {
            return res.status(400).json({ message: 'Please enter your email and password' });
        }

        const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
        const user = rows[0];

        // Same message for wrong email or wrong password (safer)
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        res.status(200).json({
            message: 'Login successful',
            token: createToken(user),
            user: publicUser(user)
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Login failed. Please try again' });
    }
};


// -----------------------------------------------------
// GET /api/auth/me   (needs a token) -> the logged-in user
// -----------------------------------------------------
exports.getMe = (req, res) => {
    res.status(200).json(publicUser(req.user));
};
