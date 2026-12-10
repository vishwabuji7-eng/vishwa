const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ quiet: true });

const db = require('./config/db');
const productRoutes = require('./routes/productroutes');
const authRoutes = require('./routes/authroutes');
const orderRoutes = require('./routes/orderroutes');
const addressRoutes = require('./routes/addressroutes');

// Login tokens cannot be created safely without a secret
if (!process.env.JWT_SECRET) {
    console.error('ERROR: JWT_SECRET is missing in backend/.env');
    process.exit(1);
}

const app = express();

// The website and the API are served from the same address, so the browser needs no CORS.
// CORS_ORIGIN (optional, comma-separated) limits which OTHER websites may call the API,
// e.g. CORS_ORIGIN=http://127.0.0.1:5500 for VS Code Live Server. Empty = allow any.
const allowedOrigins = String(process.env.CORS_ORIGIN || '')
    .split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : undefined));
app.use(express.json());

// Hosting sites (Render etc.) put a proxy in front of the app
app.set('trust proxy', 1);

// API health check
app.get('/api', (req, res) => {
    res.send('VISWA API is running successfully');
});

// Shop settings used by the website (cart limits, delivery fee).
// The website also uses this to detect an old or stopped server.
const { ORDER_RULES, UPI_SETTINGS, PAYMENT_STATUSES } = require('./controllers/ordercontroller');
const { INDIAN_STATES } = require('./controllers/addresscontroller');
app.get('/api/config', (req, res) => {
    res.json({
        status: 'ok',
        apiVersion: 3,
        maxQtyPerItem: ORDER_RULES.MAX_QTY_PER_ITEM,
        freeDeliveryMin: ORDER_RULES.FREE_DELIVERY_MIN,
        deliveryFee: ORDER_RULES.DELIVERY_FEE,
        upi: UPI_SETTINGS,              // { enabled, upiId, payeeName }
        paymentStatuses: PAYMENT_STATUSES,
        states: INDIAN_STATES
    });
});

// Product routes
app.use('/api', productRoutes);

// Login / Register routes
app.use('/api', authRoutes);

// Cart checkout / My Orders routes
app.use('/api', orderRoutes);

// Saved delivery addresses
app.use('/api', addressRoutes);

// Unknown API routes -> JSON 404 (instead of an HTML page)
app.use('/api', (req, res) => {
    res.status(404).json({ message: 'API route not found' });
});

// Uploaded product images (saved by the admin panel)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Website (Frontend folder) -> open http://localhost:5000
const FRONTEND_DIR = path.join(__dirname, '..', 'Frontend');
app.use(express.static(FRONTEND_DIR));

// Browsers ask for /favicon.ico automatically
app.get('/favicon.ico', (req, res) => res.redirect(301, '/favicon.svg'));

// Any other address -> friendly 404 page
app.use((req, res) => {
    res.status(404).sendFile(path.join(FRONTEND_DIR, '404.html'));
});

// Unexpected errors (e.g. broken JSON sent to the API) -> clean message
app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({ message: 'Invalid JSON in request body' });
    }
    console.error(error);
    res.status(500).json({ message: 'Something went wrong on the server' });
});

// Start server.
// On the hosting site AUTO_SETUP_DB=true creates any missing tables, loads the sample
// products into an empty shop and creates the admin from ADMIN_* (no terminal needed there).
const PORT = process.env.PORT || 5000;

async function checkDatabase() {
    try {
        if (String(process.env.AUTO_SETUP_DB).toLowerCase() === 'true') {
            const { setupDatabase } = require('./database/setup');
            await setupDatabase({ seed: 'if-empty', createAdmin: true, log: message => console.log('[database] ' + message) });
        } else {
            const connection = await db.getConnection();
            connection.release();
        }
        console.log('MySQL Database Connected Successfully');
    } catch (error) {
        // The website still starts, and shows a clear message instead of products
        console.log('Database Connection Error:', error.code || '', error.message);
    }
}

checkDatabase().finally(() => {
    app.listen(PORT, () => {
        console.log(`VISWA Server running on http://localhost:${PORT}`);
    });
});
