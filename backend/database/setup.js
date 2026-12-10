// Creates and upgrades the VISWA database. Safe to run any number of times: it never deletes data.
//
// Used by:
//   npm run setup-db          (scripts/setupDatabase.js)  - on your computer, local or online database
//   server.js on start-up     when AUTO_SETUP_DB=true      - on the hosting site (no terminal needed)
//
// Works on MySQL 8 and MariaDB: missing columns are found through information_schema
// instead of MariaDB-only "ADD COLUMN IF NOT EXISTS".

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const db = require('../config/db');

// Columns added after the first version of each table. Older databases get them added.
const UPGRADE_COLUMNS = [
    ['products', 'old_price',      'DECIMAL(10,2) NULL AFTER price'],
    ['orders',   'house_no',       'VARCHAR(120) NULL AFTER phone'],
    ['orders',   'landmark',       'VARCHAR(150) NULL AFTER address'],
    ['orders',   'district',       'VARCHAR(100) NULL AFTER city'],
    ['orders',   'state',          'VARCHAR(100) NULL AFTER district'],
    ['orders',   'latitude',       'DECIMAL(10,7) NULL AFTER pincode'],
    ['orders',   'longitude',      'DECIMAL(10,7) NULL AFTER latitude'],
    ['orders',   'shipping_fee',   'DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER longitude'],
    ['orders',   'payment_status', "VARCHAR(30) NOT NULL DEFAULT 'Pay on delivery' AFTER payment_method"],
    ['orders',   'upi_ref',        'VARCHAR(30) NULL AFTER payment_status'],
    ['orders',   'paid_at',        'DATETIME NULL AFTER upi_ref'],
    ['orders',   'updated_at',     'TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP']
];

// Splits a .sql file into statements, leaving out comments and the
// CREATE DATABASE / USE lines (the database comes from .env instead).
function readStatements(fileName) {
    const sql = fs.readFileSync(path.join(__dirname, fileName), 'utf8')
        .split(/\r?\n/)
        .filter(line => !line.trim().startsWith('--'))
        .join('\n');
    return sql
        .split(/;\s*(?:\r?\n|$)/)
        .map(statement => statement.trim())
        .filter(statement => statement && !/^(CREATE\s+DATABASE|USE)\b/i.test(statement));
}

// Creates the database itself if it does not exist yet (first run on XAMPP)
async function ensureDatabaseExists(log) {
    try {
        const connection = await db.getConnection();
        connection.release();
    } catch (error) {
        if (error.code !== 'ER_BAD_DB_ERROR') throw error;
        const name = db.settings.database.replace(/`/g, '');
        const server = await mysql.createConnection(db.serverConnectionOptions());
        await server.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        await server.end();
        log(`Created database "${name}"`);
    }
}

async function addMissingColumns(log) {
    const [rows] = await db.query(
        'SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()'
    );
    const existing = new Set(rows.map(row => `${row.t}.${row.c}`));
    let added = 0;
    for (const [table, column, definition] of UPGRADE_COLUMNS) {
        if (!existing.has(`${table}.${column}`)) {
            await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
            log(`Added column ${table}.${column}`);
            added++;
        }
    }
    return added;
}

// Creates the admin from ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD.
// updatePassword=false only creates a missing admin (used on server start-up).
async function ensureAdmin({ updatePassword }) {
    const name = process.env.ADMIN_NAME || 'VISWA Admin';
    const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || '';
    if (!email || password.length < 6) {
        return { result: 'skipped', email, reason: 'Set ADMIN_EMAIL and ADMIN_PASSWORD (6+ characters) first.' };
    }

    const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0 && !updatePassword) return { result: 'exists', email };

    const hashedPassword = await bcrypt.hash(password, 10);
    if (existing.length > 0) {
        await db.query('UPDATE users SET name = ?, password = ?, role = ? WHERE email = ?',
            [name, hashedPassword, 'admin', email]);
        return { result: 'updated', email };
    }
    await db.query('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
        [name, email, hashedPassword, 'admin']);
    return { result: 'created', email };
}

// seed: 'always' (INSERT IGNORE keeps existing products) or 'if-empty'
// (on start-up, so products an admin deleted are not put back).
async function setupDatabase({ seed = 'if-empty', createAdmin = false, log = console.log } = {}) {
    await ensureDatabaseExists(log);

    for (const statement of readStatements('schema.sql')) await db.query(statement);
    await addMissingColumns(log);
    log('Tables are ready');

    const [[{ count }]] = await db.query('SELECT COUNT(*) AS count FROM products');
    if (seed === 'always' || count === 0) {
        for (const statement of readStatements('seed.sql')) await db.query(statement);
        const [[after]] = await db.query('SELECT COUNT(*) AS count FROM products');
        log(`Sample products loaded (${after.count} products in the shop)`);
    }

    if (createAdmin) {
        const admin = await ensureAdmin({ updatePassword: false });
        if (admin.result === 'created') log(`Admin account created: ${admin.email}`);
        if (admin.result === 'skipped') log('Admin not created: ' + admin.reason);
    }
}

module.exports = { setupDatabase, ensureAdmin };
