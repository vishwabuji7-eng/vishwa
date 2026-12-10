-- =====================================================
-- VISWA Online Shopping Website - Database Schema
-- Works on MySQL 8 (online hosting) and MariaDB (XAMPP).
-- Safe to run more than once: it never deletes data.
--
-- Easiest (local or online database):
--   cd backend
--   npm run setup-db        -> creates these tables, adds missing columns
--                              to older databases, and loads the sample products
--
-- Or by hand on XAMPP (PowerShell):
--   Get-Content database\schema.sql | & 'C:\xampp\mysql\bin\mysql.exe' -u root
-- or paste this file into phpMyAdmin > SQL tab.
--
-- npm run setup-db skips the CREATE DATABASE / USE lines below and uses the
-- database named in .env (online hosts usually give you a fixed database name).
-- =====================================================

CREATE DATABASE IF NOT EXISTS viswa_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE viswa_db;

-- -----------------------------------------------------
-- PRODUCTS
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(255)   NOT NULL,
    description TEXT,
    price       DECIMAL(10,2)  NOT NULL,
    old_price   DECIMAL(10,2)  NULL,          -- original price, used to show "% OFF"
    category    VARCHAR(100),
    image       VARCHAR(500),
    stock       INT DEFAULT 0,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------
-- USERS (customers and admins)
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100)  NOT NULL,
    email       VARCHAR(150)  NOT NULL UNIQUE,
    password    VARCHAR(255)  NOT NULL,          -- bcrypt hash, never plain text
    phone       VARCHAR(20),
    role        ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- -----------------------------------------------------
-- ORDERS
-- address holds the street / area; house_no, landmark, district, state are separate.
-- payment_method: 'Cash on Delivery' or 'UPI / Google Pay'
-- payment_status: Pay on delivery, Awaiting payment, Verifying, Paid, Failed,
--                 Refund due, Refunded, Not required
-- upi_ref:        12-digit UPI transaction ID (UTR) entered by the customer
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT NOT NULL,
    customer_name   VARCHAR(100)  NOT NULL,
    phone           VARCHAR(20)   NOT NULL,
    house_no        VARCHAR(120)  NULL,
    address         TEXT          NOT NULL,
    landmark        VARCHAR(150)  NULL,
    city            VARCHAR(100)  NOT NULL,
    district        VARCHAR(100)  NULL,
    state           VARCHAR(100)  NULL,
    pincode         VARCHAR(10)   NOT NULL,
    latitude        DECIMAL(10,7) NULL,
    longitude       DECIMAL(10,7) NULL,
    shipping_fee    DECIMAL(10,2) NOT NULL DEFAULT 0,
    total_amount    DECIMAL(10,2) NOT NULL,   -- items + shipping_fee
    payment_method  VARCHAR(30)   NOT NULL DEFAULT 'Cash on Delivery',
    payment_status  VARCHAR(30)   NOT NULL DEFAULT 'Pay on delivery',
    upi_ref         VARCHAR(30)   NULL,
    paid_at         DATETIME      NULL,
    status          ENUM('Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled')
                    NOT NULL DEFAULT 'Pending',
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- -----------------------------------------------------
-- ADDRESSES (a customer's saved delivery addresses)
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS addresses (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    full_name   VARCHAR(100)  NOT NULL,
    phone       VARCHAR(20)   NOT NULL,
    house_no    VARCHAR(120)  NOT NULL,
    street      VARCHAR(255)  NOT NULL,
    landmark    VARCHAR(150)  NULL,
    city        VARCHAR(100)  NOT NULL,
    district    VARCHAR(100)  NOT NULL,
    state       VARCHAR(100)  NOT NULL,
    pincode     VARCHAR(10)   NOT NULL,
    latitude    DECIMAL(10,7) NULL,
    longitude   DECIMAL(10,7) NULL,
    is_default  TINYINT(1)    NOT NULL DEFAULT 0,
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- -----------------------------------------------------
-- ORDER ITEMS (one row per product in an order)
-- name and price are copied so old orders stay correct
-- even if the product is later edited or deleted.
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS order_items (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    order_id      INT NOT NULL,
    product_id    INT NULL,
    product_name  VARCHAR(255)  NOT NULL,
    price         DECIMAL(10,2) NOT NULL,
    quantity      INT NOT NULL,
    FOREIGN KEY (order_id)   REFERENCES orders(id)   ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);
