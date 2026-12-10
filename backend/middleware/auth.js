const jwt = require('jsonwebtoken');
const db = require('../config/db');

// Checks the "Authorization: Bearer <token>" header.
// On success, req.user = { id, name, email, role } (fresh from the database).
exports.protect = async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (!token) {
        return res.status(401).json({ message: 'Please log in to continue' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        const [rows] = await db.query(
            'SELECT id, name, email, phone, role FROM users WHERE id = ?',
            [decoded.id]
        );

        if (rows.length === 0) {
            return res.status(401).json({ message: 'Account not found. Please log in again' });
        }

        req.user = rows[0];
        next();
    } catch (error) {
        return res.status(401).json({ message: 'Session expired. Please log in again' });
    }
};

// Use after protect: allows only admin accounts.
exports.adminOnly = (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ message: 'Admin access only' });
    }
    next();
};
