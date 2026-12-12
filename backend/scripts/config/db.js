const mysql = require("mysql2/promise");
require("dotenv").config({ quiet: true });

// MySQL connection settings, from backend/.env (or the hosting site's environment variables).
//
// On your computer (XAMPP): DB_HOST, DB_USER, DB_PASSWORD, DB_NAME are enough.
// Online MySQL (Aiven, TiDB Cloud, Railway ...): either paste the service URL into
// DATABASE_URL, or fill DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME.
// Set DB_SSL=true when the provider requires a secure connection, and put the
// provider's CA certificate (the whole -----BEGIN CERTIFICATE----- text) in DB_SSL_CA
// if it gives you one.

// Hosting dashboards often turn a pasted certificate into one line (with "\n" text or spaces
// instead of line breaks). Rebuild the standard PEM layout so Node.js can read it.
function normalizeCertificate(text) {
    const pem = String(text).replace(/\\n/g, "\n").trim();
    if (!pem) return "";
    const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
    if (!blocks) return pem;
    return blocks.map(block => {
        const body = block
            .replace("-----BEGIN CERTIFICATE-----", "")
            .replace("-----END CERTIFICATE-----", "")
            .replace(/\s+/g, "");
        return "-----BEGIN CERTIFICATE-----\n" + body.match(/.{1,64}/g).join("\n") + "\n-----END CERTIFICATE-----";
    }).join("\n") + "\n";
}

function sslOptions() {
    const flag = String(process.env.DB_SSL || "").toLowerCase();
    const url = process.env.DATABASE_URL || "";
    const urlWantsSSL = /[?&](ssl-?mode=(required|verify_ca|verify_identity)|ssl=true)/i.test(url);
    if (flag !== "true" && !urlWantsSSL) return undefined;

    const ca = normalizeCertificate(process.env.DB_SSL_CA || "");
    return ca
        ? { ca, rejectUnauthorized: true }
        : { rejectUnauthorized: true, minVersion: "TLSv1.2" };   // providers with a public certificate
}

function connectionSettings() {
    if (process.env.DATABASE_URL) {
        const url = new URL(process.env.DATABASE_URL);
        return {
            host: url.hostname,
            port: Number(url.port) || 3306,
            user: decodeURIComponent(url.username),
            password: decodeURIComponent(url.password),
            database: decodeURIComponent(url.pathname.replace(/^\//, "")) || process.env.DB_NAME || "viswa_db"
        };
    }
    return {
        host: process.env.DB_HOST || "localhost",
        port: Number(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER || "root",
        password: process.env.DB_PASSWORD || "",
        database: process.env.DB_NAME || "viswa_db"
    };
}

const settings = connectionSettings();
const ssl = sslOptions();

const db = mysql.createPool({
    ...settings,
    ssl,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
    queueLimit: 0,
    enableKeepAlive: true          // keeps online connections from being dropped while idle
});

db.settings = { host: settings.host, port: settings.port, database: settings.database };   // safe to log: no password

// Same connection without choosing a database (used by database/setup.js to create it)
db.serverConnectionOptions = () => ({ ...settings, database: undefined, ssl });
db.normalizeCertificate = normalizeCertificate;

module.exports = db;
