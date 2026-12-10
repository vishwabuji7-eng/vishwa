// Creates (or updates) the admin account from the ADMIN_* values in backend/.env
// Run from the backend folder:  npm run create-admin
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const db = require('../config/db');
const { ensureAdmin } = require('../database/setup');

(async () => {
    try {
        const admin = await ensureAdmin({ updatePassword: true });
        if (admin.result === 'skipped') {
            console.error(admin.reason.replace('first.', 'in backend/.env first.'));
            process.exitCode = 1;
            return;
        }
        console.log(`Admin account ${admin.result}: ${admin.email}`);
        console.log('Log in on the website\'s Login page (the password is in backend/.env)');
    } catch (error) {
        console.error('Could not create admin:', error.message);
        process.exitCode = 1;
    } finally {
        await db.end();
    }
})();
