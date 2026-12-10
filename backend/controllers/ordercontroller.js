const db = require('../config/db');
const { validateAddress } = require('./addresscontroller');
const { UPI_REF_PATTERN } = require('../utils/validators');

// Order rules. Set them in backend/.env; the website reads them from /api/config,
// so the cart, checkout and server always use the same numbers.
const FREE_DELIVERY_MIN = Number(process.env.FREE_DELIVERY_MIN) || 999;  // orders of ₹999+ ship free
const DELIVERY_FEE = Number(process.env.DELIVERY_FEE) || 49;
const MAX_QTY_PER_ITEM = Number(process.env.MAX_QTY_PER_ITEM) || 10;     // per product, per order

// UPI / Google Pay: the shop's UPI ID that customers pay to (set UPI_ID in backend/.env).
// Without it the UPI option is switched off, so money can never go to a wrong account.
const UPI_ID = String(process.env.UPI_ID || '').trim();
const UPI_NAME = String(process.env.UPI_NAME || 'VISWA').trim();
const UPI_ENABLED = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.]{1,63}$/.test(UPI_ID);

if (UPI_ID && !UPI_ENABLED) {
    console.log('WARNING: UPI_ID in backend/.env does not look like a UPI ID (example: yourshop@okaxis). UPI payments are switched off.');
}

exports.ORDER_RULES = { FREE_DELIVERY_MIN, DELIVERY_FEE, MAX_QTY_PER_ITEM };
exports.UPI_SETTINGS = { enabled: UPI_ENABLED, upiId: UPI_ENABLED ? UPI_ID : '', payeeName: UPI_NAME };

const PAYMENT_METHODS = {
    cod: 'Cash on Delivery',
    upi: 'UPI / Google Pay'
};

// Payment statuses an admin can set by hand
const PAYMENT_STATUSES = ['Pay on delivery', 'Awaiting payment', 'Verifying', 'Paid', 'Failed', 'Refund due', 'Refunded', 'Not required'];
exports.PAYMENT_STATUSES = PAYMENT_STATUSES;

const round2 = (n) => Math.round(n * 100) / 100;

// What happens to the payment when an order is cancelled
const paymentStatusAfterCancel = (current) =>
    (current === 'Paid' || current === 'Verifying') ? 'Refund due' : 'Not required';

// Adds an "items" array to each order (with product image if it still exists)
const attachItems = async (orders) => {
    if (orders.length === 0) return orders;

    const ids = orders.map(order => order.id);
    const [items] = await db.query(
        `SELECT oi.*, p.image
         FROM order_items oi
         LEFT JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id IN (?)
         ORDER BY oi.id`,
        [ids]
    );

    return orders.map(order => ({
        ...order,
        items: items.filter(item => item.order_id === order.id)
    }));
};


// -----------------------------------------------------
// POST /api/orders   (logged-in customer)
// { items: [{ id, quantity }],
//   customer_name, phone, house_no, street, landmark, city, district, state, pincode,
//   latitude, longitude   (optional: shared current location)
//   payment_method: 'cod' | 'upi' }
// Prices and stock are always taken from the database, never from the browser.
// -----------------------------------------------------
exports.placeOrder = async (req, res) => {
    const body = req.body || {};

    const { address, error: addressError } = validateAddress(body);
    if (addressError) return res.status(400).json({ message: addressError });

    const methodKey = String(body.payment_method || 'cod').toLowerCase();
    const paymentMethod = PAYMENT_METHODS[methodKey];
    if (!paymentMethod) {
        return res.status(400).json({ message: 'Please choose UPI / Google Pay or Cash on Delivery' });
    }
    if (methodKey === 'upi' && !UPI_ENABLED) {
        return res.status(400).json({ message: 'UPI payment is not available right now. Please choose Cash on Delivery' });
    }
    const paymentStatus = methodKey === 'upi' ? 'Awaiting payment' : 'Pay on delivery';

    // Combine duplicate products and check quantities
    if (!Array.isArray(body.items) || body.items.length === 0) {
        return res.status(400).json({ message: 'Your cart is empty' });
    }

    const wanted = new Map();
    for (const item of body.items) {
        const id = Number(item.id ?? item.product_id);
        const quantity = Number(item.quantity);
        if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
            return res.status(400).json({ message: 'Your cart has an invalid item. Please refresh the cart' });
        }
        wanted.set(id, (wanted.get(id) || 0) + quantity);
    }

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        // Lock these product rows so two orders cannot oversell the same stock
        const [products] = await connection.query(
            'SELECT id, name, price, stock FROM products WHERE id IN (?) FOR UPDATE',
            [[...wanted.keys()]]
        );

        const orderItems = [];
        let itemsTotal = 0;

        for (const [id, quantity] of wanted) {
            const product = products.find(p => p.id === id);

            if (!product) {
                await connection.rollback();
                return res.status(400).json({ message: 'A product in your cart is no longer available. Please refresh the cart' });
            }
            if (quantity > MAX_QTY_PER_ITEM) {
                await connection.rollback();
                return res.status(400).json({ message: `You can order at most ${MAX_QTY_PER_ITEM} of "${product.name}"` });
            }
            if (quantity > product.stock) {
                await connection.rollback();
                return res.status(400).json({
                    message: product.stock > 0
                        ? `Only ${product.stock} of "${product.name}" left in stock`
                        : `"${product.name}" is out of stock`
                });
            }

            const price = Number(product.price);
            itemsTotal += price * quantity;
            orderItems.push({ id, name: product.name, price, quantity });
        }

        itemsTotal = round2(itemsTotal);
        const shippingFee = itemsTotal >= FREE_DELIVERY_MIN ? 0 : DELIVERY_FEE;
        const totalAmount = round2(itemsTotal + shippingFee);

        const [orderResult] = await connection.query(
            `INSERT INTO orders
             (user_id, customer_name, phone, house_no, address, landmark, city, district, state,
              pincode, latitude, longitude, shipping_fee, total_amount,
              payment_method, payment_status, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
            [req.user.id, address.full_name, address.phone, address.house_no, address.street,
             address.landmark, address.city, address.district, address.state, address.pincode,
             address.latitude, address.longitude, shippingFee, totalAmount,
             paymentMethod, paymentStatus]
        );
        const orderId = orderResult.insertId;

        await connection.query(
            'INSERT INTO order_items (order_id, product_id, product_name, price, quantity) VALUES ?',
            [orderItems.map(item => [orderId, item.id, item.name, item.price, item.quantity])]
        );

        for (const item of orderItems) {
            await connection.query(
                'UPDATE products SET stock = stock - ? WHERE id = ?',
                [item.quantity, item.id]
            );
        }

        await connection.commit();

        res.status(201).json({
            message: 'Order placed successfully',
            orderId,
            itemsTotal,
            shippingFee,
            totalAmount,
            paymentMethod,
            paymentStatus
        });
    } catch (error) {
        await connection.rollback().catch(() => {});
        console.error(error);
        res.status(500).json({ message: 'Could not place the order. Please try again' });
    } finally {
        connection.release();
    }
};


// -----------------------------------------------------
// GET /api/orders/my   (logged-in customer) -> their orders, newest first
// -----------------------------------------------------
exports.getMyOrders = async (req, res) => {
    try {
        const [orders] = await db.query(
            'SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC',
            [req.user.id]
        );

        res.status(200).json(await attachItems(orders));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch your orders' });
    }
};


// -----------------------------------------------------
// GET /api/orders/:id   (the order's owner, or an admin)
// -----------------------------------------------------
exports.getOrderById = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM orders WHERE id = ?', [req.params.id]);
        const order = rows[0];

        // Same 404 for "not yours" so order numbers cannot be guessed
        if (!order || (order.user_id !== req.user.id && req.user.role !== 'admin')) {
            return res.status(404).json({ message: 'Order not found' });
        }

        const [withItems] = await attachItems([order]);
        res.status(200).json(withItems);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch order' });
    }
};


// Puts an order's items back into stock (used when an order is cancelled)
const restoreStock = async (connection, orderId) => {
    const [items] = await connection.query(
        'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
        [orderId]
    );

    for (const item of items) {
        if (item.product_id) {
            await connection.query(
                'UPDATE products SET stock = stock + ? WHERE id = ?',
                [item.quantity, item.product_id]
            );
        }
    }
};


// -----------------------------------------------------
// PUT /api/orders/:id/cancel   (owner, only while status is Pending)
// Puts the items back into stock.
// -----------------------------------------------------
exports.cancelOrder = async (req, res) => {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.query(
            'SELECT * FROM orders WHERE id = ? FOR UPDATE',
            [req.params.id]
        );
        const order = rows[0];

        if (!order || order.user_id !== req.user.id) {
            await connection.rollback();
            return res.status(404).json({ message: 'Order not found' });
        }
        if (order.status !== 'Pending') {
            await connection.rollback();
            return res.status(400).json({ message: `This order is already ${order.status.toLowerCase()} and cannot be cancelled` });
        }

        await restoreStock(connection, order.id);

        const paymentStatus = paymentStatusAfterCancel(order.payment_status);
        await connection.query(
            "UPDATE orders SET status = 'Cancelled', payment_status = ? WHERE id = ?",
            [paymentStatus, order.id]
        );

        await connection.commit();
        res.status(200).json({
            message: paymentStatus === 'Refund due'
                ? 'Order cancelled. Your UPI payment will be refunded to the same account'
                : 'Order cancelled successfully'
        });
    } catch (error) {
        await connection.rollback().catch(() => {});
        console.error(error);
        res.status(500).json({ message: 'Could not cancel the order. Please try again' });
    } finally {
        connection.release();
    }
};


// -----------------------------------------------------
// PUT /api/orders/:id/payment   (owner)   { upi_ref }
// After paying with GPay / any UPI app, the customer sends the 12-digit
// UPI transaction ID. The order then shows "Verifying" until the shop
// confirms the money arrived (admin panel -> Payment -> Paid).
// -----------------------------------------------------
exports.submitUpiPayment = async (req, res) => {
    const upiRef = String((req.body || {}).upi_ref || '').replace(/\s+/g, '');

    if (!UPI_REF_PATTERN.test(upiRef)) {
        return res.status(400).json({ message: 'Please enter the 12-digit UPI transaction ID (UTR) shown in your payment app' });
    }

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.query(
            'SELECT id, user_id, status, payment_method, payment_status FROM orders WHERE id = ? FOR UPDATE',
            [req.params.id]
        );
        const order = rows[0];

        if (!order || order.user_id !== req.user.id) {
            await connection.rollback();
            return res.status(404).json({ message: 'Order not found' });
        }
        if (order.payment_method !== PAYMENT_METHODS.upi) {
            await connection.rollback();
            return res.status(400).json({ message: 'This order is Cash on Delivery. Please pay when it is delivered' });
        }
        if (order.status === 'Cancelled') {
            await connection.rollback();
            return res.status(400).json({ message: 'This order was cancelled, so no payment is needed' });
        }
        if (!['Awaiting payment', 'Failed'].includes(order.payment_status)) {
            await connection.rollback();
            return res.status(400).json({ message: `Payment for this order is already ${order.payment_status.toLowerCase()}` });
        }

        // The same UPI transaction cannot pay for two orders
        const [used] = await connection.query(
            'SELECT id FROM orders WHERE upi_ref = ? AND id <> ? LIMIT 1',
            [upiRef, order.id]
        );
        if (used.length > 0) {
            await connection.rollback();
            return res.status(400).json({ message: 'This UPI transaction ID is already used for another order. Please check it' });
        }

        await connection.query(
            "UPDATE orders SET upi_ref = ?, payment_status = 'Verifying' WHERE id = ?",
            [upiRef, order.id]
        );

        await connection.commit();
        res.status(200).json({
            message: 'Thank you! We received your payment details and will confirm them shortly',
            paymentStatus: 'Verifying'
        });
    } catch (error) {
        await connection.rollback().catch(() => {});
        console.error(error);
        res.status(500).json({ message: 'Could not save your payment details. Please try again' });
    } finally {
        connection.release();
    }
};


// =====================================================
// ADMIN ONLY
// =====================================================

const ORDER_STATUSES = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

// -----------------------------------------------------
// GET /api/admin/orders   (optional ?status=Pending)
// -----------------------------------------------------
exports.getAllOrders = async (req, res) => {
    try {
        let sql = `SELECT o.*, u.email AS customer_email
                   FROM orders o
                   JOIN users u ON u.id = o.user_id`;
        const params = [];

        if (req.query.status && ORDER_STATUSES.includes(req.query.status)) {
            sql += ' WHERE o.status = ?';
            params.push(req.query.status);
        } else if (req.query.payment && PAYMENT_STATUSES.includes(req.query.payment)) {
            sql += ' WHERE o.payment_status = ?';
            params.push(req.query.payment);
        }

        sql += ' ORDER BY o.id DESC';

        const [orders] = await db.query(sql, params);
        res.status(200).json(await attachItems(orders));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch orders' });
    }
};


// -----------------------------------------------------
// PUT /api/admin/orders/:id/status   { status }
// Delivered and Cancelled orders are final.
// Changing to Cancelled puts the items back into stock.
// -----------------------------------------------------
exports.updateOrderStatus = async (req, res) => {
    const status = String((req.body || {}).status || '');

    if (!ORDER_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'Invalid status. Use: ' + ORDER_STATUSES.join(', ') });
    }

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.query(
            'SELECT id, status, payment_method, payment_status FROM orders WHERE id = ? FOR UPDATE',
            [req.params.id]
        );
        const order = rows[0];

        if (!order) {
            await connection.rollback();
            return res.status(404).json({ message: 'Order not found' });
        }
        if (order.status === status) {
            await connection.rollback();
            return res.status(400).json({ message: `Order is already ${status}` });
        }
        if (order.status === 'Delivered' || order.status === 'Cancelled') {
            await connection.rollback();
            return res.status(400).json({ message: `A ${order.status.toLowerCase()} order cannot be changed` });
        }

        // Keep the payment status in step with the order
        let paymentStatus = order.payment_status;
        if (status === 'Cancelled') {
            await restoreStock(connection, order.id);
            paymentStatus = paymentStatusAfterCancel(order.payment_status);
        } else if (status === 'Delivered' && order.payment_status === 'Pay on delivery') {
            paymentStatus = 'Paid';   // cash collected by the delivery person
        }

        await connection.query(
            `UPDATE orders SET status = ?, payment_status = ?,
                    paid_at = IF(? = 'Paid' AND paid_at IS NULL, NOW(), paid_at)
             WHERE id = ?`,
            [status, paymentStatus, paymentStatus, order.id]
        );

        await connection.commit();
        res.status(200).json({ message: `Order #${order.id} marked as ${status}`, status, paymentStatus });
    } catch (error) {
        await connection.rollback().catch(() => {});
        console.error(error);
        res.status(500).json({ message: 'Could not update the order status' });
    } finally {
        connection.release();
    }
};


// -----------------------------------------------------
// PUT /api/admin/orders/:id/payment   { payment_status }
// e.g. after checking the UPI transaction in the shop's bank / UPI app:
// Verifying -> Paid (money received) or Failed (not found, customer can re-enter the ID)
// -----------------------------------------------------
exports.updatePaymentStatus = async (req, res) => {
    const paymentStatus = String((req.body || {}).payment_status || '');

    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
        return res.status(400).json({ message: 'Invalid payment status. Use: ' + PAYMENT_STATUSES.join(', ') });
    }

    try {
        const [rows] = await db.query(
            'SELECT id, payment_status FROM orders WHERE id = ?',
            [req.params.id]
        );
        const order = rows[0];

        if (!order) return res.status(404).json({ message: 'Order not found' });
        if (order.payment_status === paymentStatus) {
            return res.status(400).json({ message: `Payment is already ${paymentStatus}` });
        }

        await db.query(
            `UPDATE orders SET payment_status = ?,
                    paid_at = CASE WHEN ? = 'Paid' THEN COALESCE(paid_at, NOW())
                                   WHEN ? IN ('Failed', 'Awaiting payment') THEN NULL
                                   ELSE paid_at END
             WHERE id = ?`,
            [paymentStatus, paymentStatus, paymentStatus, order.id]
        );

        res.status(200).json({ message: `Order #${order.id} payment marked as ${paymentStatus}`, paymentStatus });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Could not update the payment status' });
    }
};


// -----------------------------------------------------
// GET /api/admin/stats   -> numbers for the admin dashboard
// -----------------------------------------------------
exports.getDashboardStats = async (req, res) => {
    try {
        const [[products]] = await db.query(
            `SELECT COUNT(*) AS total,
                    COALESCE(SUM(stock <= 5), 0) AS lowStock,
                    COALESCE(SUM(stock = 0), 0) AS outOfStock
             FROM products`
        );
        const [[orders]] = await db.query(
            `SELECT COUNT(*) AS total,
                    COALESCE(SUM(status = 'Pending'), 0) AS pending,
                    COALESCE(SUM(payment_status = 'Verifying'), 0) AS toVerify,
                    COALESCE(SUM(CASE WHEN status <> 'Cancelled' THEN total_amount END), 0) AS revenue
             FROM orders`
        );
        const [[customers]] = await db.query(
            "SELECT COUNT(*) AS total FROM users WHERE role = 'customer'"
        );
        const [lowStockProducts] = await db.query(
            'SELECT id, name, stock FROM products WHERE stock <= 5 ORDER BY stock, name LIMIT 10'
        );

        res.status(200).json({
            products: {
                total: Number(products.total),
                lowStock: Number(products.lowStock),
                outOfStock: Number(products.outOfStock)
            },
            orders: {
                total: Number(orders.total),
                pending: Number(orders.pending),
                toVerify: Number(orders.toVerify),
                revenue: Number(orders.revenue)
            },
            customers: Number(customers.total),
            lowStockProducts
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to load dashboard' });
    }
};