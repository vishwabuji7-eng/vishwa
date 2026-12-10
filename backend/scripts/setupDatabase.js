// Creates / upgrades all tables and loads the sample products, using the database in backend/.env.
// Works for XAMPP on your computer and for an online MySQL database. Never deletes data.
// Run from the backend folder:  npm run setup-db
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const db = require('../config/db');
const { setupDatabase } = require('../database/setup');

(async () => {
    const { host, port, database } = db.settings;
    console.log(`Setting up database "${database}" on ${host}:${port} ...`);
    try {
        await setupDatabase({ seed: 'always' });
        console.log('Done. Next: npm run create-admin');
    } catch (error) {
        console.error('Database setup failed:', error.code || '', error.message);
        process.exitCode = 1;
    } finally {
        await db.end();
    }
})();
