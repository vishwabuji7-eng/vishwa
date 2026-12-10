<div align="center">

# VISWA – Online Shopping Website

**A complete, responsive e-commerce website: browse, add to cart, check out with a saved address and pay by Google Pay / UPI or Cash on Delivery.**

Built with HTML, CSS and vanilla JavaScript on the front end, and Node.js (Express) with MySQL on the back end.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL%20%2F%20MariaDB-XAMPP-4479A1?logo=mysql&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?logo=javascript&logoColor=black)
![Responsive](https://img.shields.io/badge/Design-responsive-c8963e)

</div>

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Upload to GitHub](#upload-to-github)
- [Deploy online (live website)](#deploy-online-live-website)
- [How payments work](#how-payments-work)
- [API reference](#api-reference)
- [Database](#database)
- [Troubleshooting](#troubleshooting)
- [Credits](#credits)

---

## Features

### For customers
- **Modern home page**: photo hero, "Shop the collections" banners, *Today's top deals*, promotional banner, smooth scroll animations.
- **Find products fast**: live search as you type, category filters, and sorting by price, discount or name.
- **Product pages**: large photo, discount and "You save", stock status, quantity picker and related products.
- **Cart**: saved in the browser, quantity +/−, remove items, free-delivery progress bar, and a fixed checkout bar on phones.
- **Accounts**: register, log in and log out. Passwords are hashed with bcrypt and logins use JWT tokens.
- **Checkout**:
  - Full Indian delivery address: house, street, landmark, city, district, state and PIN code.
  - Optional **"Use my current location"** button that attaches a map position to the order.
  - **Saved addresses**: pick, edit or delete them, with a default address.
  - Payment by **Google Pay / UPI** (app button on phones, QR code on computers) or **Cash on Delivery**.
- **My Orders**:
  - Order confirmation banner.
  - Progress tracker: Placed → Processing → Shipped → Delivered.
  - Payment status, and *Pay now* for unpaid UPI orders.
  - Cancel an order while it is still *Pending*.

### For the shop owner (admin panel)
- **Dashboard**: revenue, orders, products, customers, UPI payments waiting to be checked and low-stock products.
- **Products**: add, edit and delete products, upload an image (or paste a URL), and set the discount price and stock.
- **Orders**:
  - Filter by order status or payment status.
  - Change the order status.
  - Confirm UPI payments: **✓ Payment received** or **Not received**.
  - See the full address with a **Google Maps** link.

### Under the hood
- Prices, stock and totals are always calculated on the server, so the browser cannot change a price.
- Stock rows are locked during checkout, so two customers cannot buy the last item at the same time.
- Cancelling an order puts the items back into stock and updates the payment status (e.g. *Refund due*).
- The same UPI transaction ID cannot be used for two orders.
- Responsive from 360 px phones to wide desktops, and the animations respect *reduced motion*.
- Clear messages for every error, an empty state on every list, and a friendly 404 page.

---

## Tech stack

| Layer     | Technology |
|-----------|------------|
| Front end | HTML5, CSS3 (custom design system, no framework), vanilla JavaScript (`fetch`) |
| Back end  | Node.js 18+, Express 5 |
| Database  | MySQL / MariaDB (e.g. XAMPP) via `mysql2` (connection pool, transactions) |
| Security  | `bcryptjs` (password hashing), `jsonwebtoken` (login tokens) |
| Uploads   | `multer` (product images) |
| Dev tools | `nodemon` (auto-restart), XAMPP (local MySQL / MariaDB + phpMyAdmin) |
| Hosting   | Render (Node.js web service) + an online MySQL 8 database (e.g. Aiven) — see [Deploy online](#deploy-online-live-website) |

No build step: the Express server serves the website and the API from one address,
so the same setup works on your computer and online, with no API URL to change and no CORS setup needed.

---

## Project structure

```
vishwa/
├── README.md
├── .gitignore                     # keeps node_modules, .env and secrets out of GitHub
├── render.yaml                    # hosting settings for Render (one-click deploy)
├── backend/
│   ├── server.js                  # Express app: API routes + serves the website
│   ├── package.json, package-lock.json
│   ├── .env.example               # copy to .env and fill in (never commit .env)
│   ├── config/
│   │   └── db.js                  # MySQL connection pool (local XAMPP or online MySQL with SSL)
│   ├── controllers/
│   │   ├── productcontroller.js   # products, categories, image upload
│   │   ├── authcontroller.js      # register, login, current user
│   │   ├── addresscontroller.js   # saved addresses + address validation
│   │   └── ordercontroller.js     # checkout, orders, payments, admin stats
│   ├── routes/
│   │   ├── productroutes.js
│   │   ├── authroutes.js
│   │   ├── addressroutes.js
│   │   └── orderroutes.js
│   ├── middleware/
│   │   ├── auth.js                # protect (logged in) and adminOnly
│   │   └── upload.js              # product image uploads
│   ├── utils/
│   │   └── validators.js          # shared rules: email, phone, PIN code, UPI ID
│   ├── database/
│   │   ├── schema.sql             # all tables (MySQL 8 and MariaDB, safe to re-run)
│   │   ├── seed.sql               # 26 sample products
│   │   └── setup.js               # runs both files + upgrades older databases
│   ├── scripts/
│   │   ├── setupDatabase.js       # npm run setup-db
│   │   └── createAdmin.js         # npm run create-admin: creates or updates the admin account
│   └── uploads/                   # product images uploaded from the admin panel
└── Frontend/
    ├── index.html                 # home: hero, collections, deals, products
    ├── product.html               # product details
    ├── cart.html                  # shopping cart
    ├── checkout.html              # details, address, location, payment
    ├── orders.html                # my orders + Google Pay / UPI payment screen
    ├── login.html, register.html
    ├── admin.html, admin.js       # admin panel
    ├── 404.html, favicon.svg
    ├── script.js                  # shared JavaScript for every page
    ├── qrcode.js                  # small QR code generator for UPI payments
    └── style.css                  # the whole design system (sections 1–19)
```

---

## Getting started

**Requirements:** [Node.js](https://nodejs.org/) 18 or newer, and MySQL or MariaDB (the easiest option on Windows is [XAMPP](https://www.apachefriends.org/)).

> **Windows PowerShell tip:** if `npm` says *"running scripts is disabled on this system"*, type `npm.cmd` instead of `npm` in every command below.

1. **Get the code**
   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git
   cd <your-repo>/backend
   ```

2. **Install packages**
   ```bash
   npm install
   ```

3. **Create your settings file**
   ```bash
   cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
   ```
   Open `.env` and set at least a long random `JWT_SECRET` and your own `ADMIN_PASSWORD` (see [Configuration](#configuration)).

4. **Start MySQL**: in XAMPP, click **Start** next to *MySQL*.

5. **Create the database, tables and sample products.** Safe to run again: it never deletes data.
   ```bash
   npm run setup-db
   ```
   (Or paste `database/schema.sql` and then `database/seed.sql` into **phpMyAdmin → SQL**.)

6. **Create the admin account** (uses `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`):
   ```bash
   npm run create-admin
   ```

7. **Start the server**
   ```bash
   npm run dev        # auto-restarts when you edit backend files
   # or: npm start
   ```
   You should see:
   ```
   VISWA Server running on http://localhost:5000
   MySQL Database Connected Successfully
   ```

8. **Open <http://localhost:5000>** in your browser.

> Always open the website through the server address, not by double-clicking the HTML files.

### Logins

| Role     | How |
|----------|-----|
| Admin    | `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`. After changing them, run `npm run create-admin` again. |
| Customer | Create an account on the **Register** page. |

---

## Configuration

All settings live in `backend/.env`. Restart the server after changing them.

| Key | Example | What it does |
|-----|---------|--------------|
| `PORT` | `5000` | Port of the website and API |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | `localhost`, `3306`, `root`, *(empty)*, `viswa_db` | MySQL connection (XAMPP defaults) |
| `DATABASE_URL` | `mysql://user:pass@host:port/db` | Online MySQL in one line; replaces the `DB_*` values |
| `DB_SSL`, `DB_SSL_CA` | `true`, *certificate text* | Secure connection to an online MySQL; paste the provider's CA certificate |
| `AUTO_SETUP_DB` | `true` on the host | On start-up: create missing tables, load sample products into an empty shop, create the admin |
| `CORS_ORIGIN` | *(empty)* | Other websites allowed to call the API (not needed: the site and API share one address) |
| `JWT_SECRET` | *long random text* | Signs login tokens. **Keep it private.** |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | | Admin account created by `npm run create-admin` |
| `MAX_QTY_PER_ITEM` | `10` | Most units of one product per order |
| `FREE_DELIVERY_MIN` | `999` | Orders of this amount or more ship free |
| `DELIVERY_FEE` | `49` | Delivery charge below that amount |
| `UPI_ID` | `yourshop@okaxis` | The shop's UPI ID for Google Pay / UPI payments. **Leave empty to switch UPI off** (only Cash on Delivery is offered). |
| `UPI_NAME` | `VISWA` | Name shown to customers on the payment screen |

The website reads these rules from `GET /api/config`, so the cart, checkout and server always agree.

---

## Upload to GitHub

1. Install [Git for Windows](https://git-scm.com/download/win) and create a free account on [github.com](https://github.com).
2. On GitHub click **New repository**, name it (e.g. `viswa-online-shopping`), keep it **Public**, and do **not** add a README (this project has one).
3. In PowerShell, from the project folder:
   ```powershell
   cd C:\vishwa
   git init
   git add .
   git status        # check: no .env and no node_modules in the list
   git commit -m "VISWA Online Shopping Website"
   git branch -M main
   git remote add origin https://github.com/<your-username>/viswa-online-shopping.git
   git push -u origin main
   ```
   Git asks you to sign in to GitHub in the browser the first time.

`.gitignore` keeps `node_modules/`, `backend/.env` and other secret files out of the upload.
Anyone who downloads the code runs `npm install` and creates their own `.env` from `.env.example`.

---

## Deploy online (live website)

The whole site (pages + API) runs as **one Render web service**, and the data lives in an **online MySQL 8 database**.
Both have free plans. You need the code on GitHub first.

### 1. Create the online MySQL database
1. Create a free MySQL service, for example on [Aiven](https://aiven.io/mysql) (any MySQL 8 host works, e.g. TiDB Cloud or Railway).
2. From the service's overview page copy:
   - the **Service URI** (`mysql://avnadmin:…@…:port/defaultdb?ssl-mode=REQUIRED`), and
   - the **CA certificate** (open/download it and copy all of its text).

You do not need to create any tables: the server does it on its first start.

### 2. Create the website on Render
1. Sign in to [render.com](https://render.com) with GitHub.
2. Click **New → Blueprint**, pick this repository. Render reads `render.yaml`.
3. Fill in the values it asks for:

   | Key | Value |
   |-----|-------|
   | `DATABASE_URL` | the Service URI from step 1 |
   | `DB_SSL_CA` | the CA certificate text from step 1 |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the admin login for the live site (choose a strong password) |
   | `UPI_ID` | your shop's UPI ID, or leave empty for Cash on Delivery only |

   `JWT_SECRET` is generated by Render automatically.
4. Click **Apply**. After the build, the log shows
   `[database] Tables are ready`, `Sample products loaded`, `Admin account created`, `MySQL Database Connected Successfully`.
5. Open the address Render shows (`https://<name>.onrender.com`). That is the live website link.

### Optional: website pages on GitHub Pages

GitHub Pages hosts **only files**: it cannot run Node.js or MySQL, so on its own it shows
*"Could not load products right now"*. The Render link above already serves the complete site.
If you also want the pages on GitHub Pages, they must call the Render backend:

1. In `Frontend/script.js` set your Render address (no slash at the end):
   ```js
   const LIVE_BACKEND_URL = 'https://viswa-online-shopping.onrender.com';
   ```
2. On Render set `CORS_ORIGIN` to your Pages address without a path, e.g. `https://yourname.github.io`.
3. GitHub Pages publishes from the repository root or a `docs/` folder, not `Frontend/`.
   With the repository published from the root, the shop is at
   `https://yourname.github.io/<repo>/Frontend/index.html`.

Products, images, cart, login, checkout, orders and the admin panel then work from the Pages address too.

**Good to know**
- Free Render services sleep after about 15 minutes without visitors; the first visit after that takes up to a minute to wake up.
- On Render's free plan, uploaded image *files* are lost when the service restarts. In the admin panel, add product photos by **image URL** on the live site.
- Every `git push` to GitHub redeploys the site automatically.

---

## How payments work

**Cash on Delivery:** the order is placed with payment status *Pay on delivery*. When the admin marks it *Delivered*, the payment becomes *Paid* automatically.

**Google Pay / UPI** (direct to the shop's UPI ID, no payment-gateway account needed):

1. The customer chooses **Google Pay / UPI** and places the order. The payment status is *Awaiting payment*.
2. A payment screen opens:
   - On a **phone**, the *Pay with Google Pay / UPI app* button opens GPay, PhonePe, Paytm or BHIM with the amount filled in.
   - On a **computer**, the customer scans the **QR code** with their phone.
3. After paying, the customer enters the **12-digit UPI transaction ID (UTR)** from their receipt. The status becomes *Verifying*.
4. The admin checks that the money arrived in the shop's bank / UPI app and clicks **✓ Payment received** (*Paid*) or **Not received** (*Failed*). With *Failed*, the customer can enter the ID again.

> Fully automatic confirmation ("payment successful" with no manual check) needs a payment gateway such as Razorpay or Cashfree with a merchant account. The order and payment tables are ready for that upgrade.

Payment statuses: `Pay on delivery`, `Awaiting payment`, `Verifying`, `Paid`, `Failed`, `Refund due`, `Refunded`, `Not required`.

---

## API reference

Base URL: `http://localhost:5000/api`. 🔒 = needs the header `Authorization: Bearer <token>`. 👑 = admin only.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | `/config` | Shop rules, UPI settings, list of states |
| GET    | `/products?category=&search=` | List products (both filters optional) |
| GET    | `/products/:id` | One product |
| GET    | `/categories` | Category names |
| POST   | `/products` 👑 | Add a product (JSON, or form-data with an `image` file) |
| PUT    | `/products/:id` 👑 | Update a product (send only the changed fields) |
| DELETE | `/products/:id` 👑 | Delete a product |
| POST   | `/auth/register` | `{ name, email, password, phone? }` → token + user |
| POST   | `/auth/login` | `{ email, password }` → token + user |
| GET    | `/auth/me` 🔒 | The logged-in user |
| GET    | `/addresses` 🔒 | My saved addresses (default first) |
| POST   | `/addresses` 🔒 | Save an address |
| PUT    | `/addresses/:id` 🔒 | Update a saved address |
| DELETE | `/addresses/:id` 🔒 | Delete a saved address |
| POST   | `/orders` 🔒 | Place an order (body below) |
| GET    | `/orders/my` 🔒 | My orders with their items |
| GET    | `/orders/:id` 🔒 | One order (owner or admin) |
| PUT    | `/orders/:id/cancel` 🔒 | Cancel my *Pending* order (stock is restored) |
| PUT    | `/orders/:id/payment` 🔒 | `{ upi_ref }`: send the 12-digit UPI transaction ID |
| GET    | `/admin/stats` 👑 | Dashboard numbers |
| GET    | `/admin/orders?status=` or `?payment=` 👑 | All orders, optionally filtered |
| PUT    | `/admin/orders/:id/status` 👑 | `{ status }`: *Delivered* and *Cancelled* are final |
| PUT    | `/admin/orders/:id/payment` 👑 | `{ payment_status }`, e.g. confirm a UPI payment |

**Place an order:**

```json
POST /api/orders
{
  "items": [{ "id": 22, "quantity": 1 }],
  "customer_name": "Priya Kumar",
  "phone": "9123456789",
  "house_no": "Flat 3B, Sri Sai Residency",
  "street": "4th Cross Street, Anna Nagar West",
  "landmark": "Near Tower Park",
  "city": "Chennai",
  "district": "Chennai",
  "state": "Tamil Nadu",
  "pincode": "600040",
  "latitude": 13.085012,
  "longitude": 80.210145,
  "payment_method": "upi"
}
```

`landmark`, `latitude` and `longitude` are optional. `payment_method` is `"cod"` or `"upi"`. Prices are never sent: the server reads them from the database.

---

## Database

`backend/database/schema.sql` creates the database `viswa_db` with five tables:

| Table | Holds |
|-------|-------|
| `products` | name, description, price, old price (for discounts), category, image, stock |
| `users` | customers and admins (bcrypt password hashes, role) |
| `addresses` | customers' saved delivery addresses, with optional map location |
| `orders` | delivery details, location, totals, payment method / status / UTR, order status |
| `order_items` | products of each order; the name and price are copied, so old orders never change |

The file only adds missing tables and columns, so it is safe to run on an existing database.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `npm : running scripts is disabled on this system` | Use `npm.cmd` instead of `npm`, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once. |
| `Database Connection Error` on start | Start **MySQL** in XAMPP and check the `DB_*` values in `.env`. |
| `Unknown database 'viswa_db'` | Run `npm run setup-db` (Getting started, step 5). If you have two XAMPP folders, make sure the MySQL you started is the one holding your data. |
| `Cannot find module './routes/...'` | A folder inside `backend` was renamed or moved. The folder must be called exactly `routes` (also `controllers`, `config`, `middleware`). |
| Live site: `self-signed certificate` / SSL error in the Render log | Paste the provider's CA certificate into `DB_SSL_CA`. |
| A yellow banner says the server is *not running* or *an OLD version* | Start the server, or stop the old one (**Ctrl + C**) and start it again. |
| `EADDRINUSE: port 5000` | The server is already running in another terminal. Stop it, or change `PORT`. |
| UPI option says *Not available* | Set `UPI_ID` in `.env` and restart the server. |
| "Use my current location" does nothing | Browsers allow location only on `https://` or `localhost`, and the customer must allow it. |
| Changes don't show in the browser | Press **Ctrl + F5** to reload without the cache. |
| Product or banner images missing | Sample images load from the internet (DummyJSON and Unsplash). Upload your own from the admin panel to work offline. |

---

## Credits

- Sample product photos: [DummyJSON](https://dummyjson.com/) demo catalogue.
- Banner and hero photos: [Unsplash](https://unsplash.com/) (free to use under the Unsplash License).
- Font: [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans) (Google Fonts, SIL Open Font License).

`backend/.env` holds your secrets and is listed in `.gitignore`. Never upload it.
