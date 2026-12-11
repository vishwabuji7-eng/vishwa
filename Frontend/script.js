/* =================================
   VISWA - SHARED FRONTEND SCRIPT
   Used by every page of the website
================================= */

// Where the backend (Node.js + Express + MySQL) is.
// - Opened through the backend itself (http://localhost:5000, or the Render website):
//   the API is on the same address, so nothing needs to be set.
// - Double-clicked file (file://) or VS Code Live Server (port 5500/5501): the local backend.
// - Pages hosted on a static-only site such as GitHub Pages, which cannot run Node.js or MySQL:
//   put the address of your deployed backend in LIVE_BACKEND_URL,
//   e.g. 'https://viswa-online-shopping.onrender.com' (no slash at the end).
const LIVE_BACKEND_URL = 'https://vishwa-backend.onrender.com';
const LOCAL_BACKEND_URL = 'http://localhost:5000';

const IS_LOCAL_SITE = location.protocol === 'file:' ||
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

function pickApiBase() {
    if (location.protocol === 'file:' || ['5500', '5501'].includes(location.port)) return LOCAL_BACKEND_URL;
    if (IS_LOCAL_SITE || !LIVE_BACKEND_URL) return '';
    const backend = LIVE_BACKEND_URL.replace(/\/+$/, '');
    return new URL(backend).origin === location.origin ? '' : backend;
}
const API_BASE = pickApiBase();

if (!IS_LOCAL_SITE && !API_BASE && /\.github\.io$/.test(location.hostname)) {
    console.error('VISWA: GitHub Pages cannot run the backend. Set LIVE_BACKEND_URL in script.js ' +
                  'to your deployed backend address (see README > Deploy online).');
}

// Remember the website's home folder ("/" or "/<repo>/" on GitHub Pages) for 404.html
if (!window.VISWA_IS_404) {
    try { localStorage.setItem('viswa_home', location.pathname.replace(/[^/]*$/, '')); } catch (e) { /* private mode */ }
}

// Shop rules. These defaults are replaced by the server's values from /api/config
// (set in backend/.env), so the website and server always agree.
let MAX_QTY_PER_ITEM = 10;      // most of one product per order
let FREE_DELIVERY_MIN = 999;    // free delivery from this amount
let DELIVERY_FEE = 49;
let UPI_SETTINGS = { enabled: false, upiId: '', payeeName: 'VISWA' };   // from /api/config
let INDIAN_STATES = [];
let PAYMENT_STATUS_LIST = [];   // used by the admin panel

// On your own computer the banner explains how to start the server;
// on the live website visitors see a plain "try again" message instead.
const SERVER_HELP = IS_LOCAL_SITE
    ? 'Start or restart the backend: open a terminal in C:\\vishwa\\backend, ' +
      'press Ctrl + C to stop the old server, then run: npm run dev'
    : 'The shop is temporarily unavailable. Please wait a minute and refresh the page';

const CART_KEY = 'viswa_cart';

// Reads the saved cart safely. A damaged or old-format value (left by an earlier version of the
// site, or by another project opened on the same address) must never stop the shop or the
// Add to Cart buttons from working: bad entries are skipped and repeated products merged.
// The cart page then refreshes every item's name, price, image and stock from the server.
function loadSavedCart(raw) {
    let saved;
    try { saved = JSON.parse(raw || '[]'); } catch (error) { saved = []; }
    if (!Array.isArray(saved)) saved = [];

    const items = new Map();
    saved.forEach(item => {
        if (!item || typeof item !== 'object') return;
        const id = Number(item.id);
        const quantity = Math.floor(Number(item.quantity ?? item.qty) || 0);
        if (!Number.isInteger(id) || id <= 0 || quantity <= 0) return;

        if (items.has(id)) {
            items.get(id).quantity += quantity;
            return;
        }
        const clean = { id, name: String(item.name || ''), price: Number(item.price) || 0, image: item.image || '', quantity };
        if (Number.isFinite(Number(item.stock)) && item.stock !== null && item.stock !== '') clean.stock = Number(item.stock);
        items.set(id, clean);
    });
    return [...items.values()];
}

function readSavedCart() {
    try { return loadSavedCart(localStorage.getItem(CART_KEY)); } catch (error) { return []; }   // storage blocked
}

let cart = readSavedCart();
let allProducts = [];          // products currently shown on the home page
let currentCategory = 'All';
let currentSearch = '';


/* ---------- Helpers ---------- */

// Prevents product text from the database breaking the page (XSS safety)
function escapeHTML(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// 1299 -> "₹1,299"
function formatPrice(value) {
    return '₹' + Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

const PLACEHOLDER_IMAGE =
    'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">' +
        '<rect width="100%" height="100%" fill="#f1f1f1"/>' +
        '<text x="50%" y="50%" fill="#999" font-family="Arial" font-size="20" ' +
        'text-anchor="middle" dominant-baseline="middle">No Image</text></svg>'
    );

// Uploaded images are stored as "/uploads/..."; external ones as "https://..."
function imageUrl(image) {
    if (!image) return PLACEHOLDER_IMAGE;
    if (image.startsWith('http') || image.startsWith('data:')) return image;
    return API_BASE + image;
}

function discountPercent(product) {
    const price = Number(product.price);
    const oldPrice = Number(product.old_price);
    if (!oldPrice || oldPrice <= price) return 0;
    return Math.round(((oldPrice - price) / oldPrice) * 100);
}

// fetch() with clear messages when the server is stopped or outdated
async function fetchAPI(path, options) {
    let response;
    try {
        response = await fetch(API_BASE + path, options);
    } catch (networkError) {
        const error = new Error('Cannot reach the VISWA server. ' + SERVER_HELP);
        error.status = 0;
        throw error;
    }

    const isJSON = (response.headers.get('content-type') || '').includes('application/json');
    const data = isJSON ? await response.json().catch(() => ({})) : {};

    // A 404 that is not our JSON answer means the running server is an old version
    if (response.status === 404 && !isJSON) {
        const error = new Error(IS_LOCAL_SITE
            ? 'This feature is missing on the running server (it is an old version). ' + SERVER_HELP
            : 'No VISWA backend answered at ' + (API_BASE || location.origin) + '. ' + SERVER_HELP);
        error.status = 404;
        error.serverOutdated = true;
        throw error;
    }

    return { response, data };
}

async function apiGet(path) {
    const { response, data } = await fetchAPI(path);
    if (!response.ok) {
        const error = new Error(data.message || 'Request failed');
        error.status = response.status;
        throw error;
    }
    return data;
}

// Loads the shop rules. If this fails, the server is stopped or outdated:
// show a banner at the top of the page explaining how to fix it.
async function loadConfig() {
    try {
        const config = await apiGet('/api/config');
        MAX_QTY_PER_ITEM = Number(config.maxQtyPerItem) || MAX_QTY_PER_ITEM;
        FREE_DELIVERY_MIN = Number(config.freeDeliveryMin) || FREE_DELIVERY_MIN;
        if (Number.isFinite(Number(config.deliveryFee))) DELIVERY_FEE = Number(config.deliveryFee);   // 0 is allowed
        if (config.upi) UPI_SETTINGS = config.upi;
        if (Array.isArray(config.states)) INDIAN_STATES = config.states;
        if (Array.isArray(config.paymentStatuses)) PAYMENT_STATUS_LIST = config.paymentStatuses;
        return true;
    } catch (error) {
        showServerBanner(!IS_LOCAL_SITE
            ? 'Login, checkout and orders are not available right now.'
            : error.status === 0
                ? 'The VISWA server is not running, so login, cart checkout and orders will not work.'
                : 'The VISWA server is running an OLD version, so login, checkout and orders will not work.');
        return false;
    }
}

function showServerBanner(message) {
    if (document.getElementById('serverBanner')) return;
    const banner = document.createElement('div');
    banner.id = 'serverBanner';
    banner.className = 'server-banner';
    banner.innerHTML = `<strong>⚠ ${escapeHTML(message)}</strong>
        <span>${escapeHTML(SERVER_HELP)} — then refresh this page.</span>`;
    document.body.prepend(banner);
}

// Small pop-up message at the bottom of the screen (instead of alert).
// action (optional): { label: 'View cart', href: 'cart.html' } adds a button.
function showToast(message, type = 'success', action = null) {
    let toast = document.getElementById('toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
    }

    toast.innerHTML = `<span>${escapeHTML(message)}</span>` +
        (action ? `<a class="toast-action" href="${escapeHTML(action.href)}">${escapeHTML(action.label)}</a>` : '');
    toast.className = 'toast show ' + type;

    clearTimeout(toast.hideTimer);
    toast.hideTimer = setTimeout(() => toast.classList.remove('show'), action ? 5000 : 2800);
}

// Writes the free-delivery amount into every element with class "js-free-min"
function showShopRules() {
    document.querySelectorAll('.js-free-min').forEach(el => {
        el.textContent = formatPrice(FREE_DELIVERY_MIN);
    });

    // Payment methods actually offered (UPI only when the shop has set its UPI ID)
    document.querySelectorAll('.js-pay-methods').forEach(el => {
        el.textContent = UPI_SETTINGS.enabled ? 'Google Pay / UPI or Cash on Delivery' : 'Cash on Delivery';
    });
}

// Sections with class "reveal" fade in when they scroll into view
function setupRevealAnimations() {
    const sections = document.querySelectorAll('.reveal');
    if (!sections.length) return;

    if (!('IntersectionObserver' in window)) {
        sections.forEach(section => section.classList.add('visible'));
        return;
    }

    document.documentElement.classList.add('js-reveal');
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

    sections.forEach(section => observer.observe(section));
}

// Simple outline icons used inside generated HTML
const ICONS = {
    bag: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l1 13H5L6 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
    box: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/></svg>',
    trash: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    check: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
};


/* ---------- Cart (saved in localStorage) ---------- */

function saveCart() {
    try {
        localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (error) {
        // Storage full or blocked (e.g. some private-browsing modes): the cart still works on this page
        console.warn('VISWA: could not save the cart in this browser', error);
    }
    updateCart();
}

// Every product shown on the page, by id (used by the Add to Cart buttons)
const knownProducts = new Map();

function rememberProducts(products) {
    products.forEach(product => knownProducts.set(product.id, product));
}

function cartQuantity(productId) {
    const item = cart.find(i => i.id === productId);
    return item ? item.quantity : 0;
}

// Most of this product one order may contain: limited by stock and the shop limit
function maxAllowedFor(product) {
    return Math.max(0, Math.min(Number(product.stock) || 0, MAX_QTY_PER_ITEM));
}

// How many more can still be added to the cart
function remainingFor(product) {
    return Math.max(0, maxAllowedFor(product) - cartQuantity(product.id));
}

// product: an object from the API. quantity: number to add.
// Adds as many as allowed; if fewer than requested fit, says so clearly.
function addProductToCart(product, quantity) {
    const stock = Number(product.stock) || 0;
    const maxAllowed = maxAllowedFor(product);
    const inCart = cartQuantity(product.id);
    const remaining = remainingFor(product);
    quantity = Math.max(1, Math.floor(Number(quantity) || 1));

    if (stock <= 0) {
        showToast('Sorry, this product is out of stock', 'error');
        return false;
    }
    if (remaining === 0) {
        showToast(`You already have ${inCart} in your cart — the most you can order of this product`, 'error');
        refreshBuyControls(product.id);
        return false;
    }

    const toAdd = Math.min(quantity, remaining);
    const existing = cart.find(item => item.id === product.id);

    if (existing) {
        existing.quantity += toAdd;
        existing.price = Number(product.price);   // keep latest price
        existing.stock = stock;
    } else {
        cart.push({
            id: product.id,
            name: product.name,
            price: Number(product.price),
            image: product.image,
            stock: stock,
            quantity: toAdd
        });
    }

    saveCart();

    if (toAdd < quantity) {
        showToast(`Added ${toAdd} (limit is ${maxAllowed} per order). You now have ${inCart + toAdd} in your cart`,
                  'error', { label: 'View cart', href: 'cart.html' });
    } else {
        showToast(`${toAdd} × ${product.name} added to cart (${inCart + toAdd} in cart)`,
                  'success', { label: 'View cart', href: 'cart.html' });
    }

    refreshBuyControls(product.id);
    return true;
}

// Called by every "ADD TO CART" button (product cards and product page)
async function addToCart(productId, button) {
    let product = knownProducts.get(Number(productId));

    // Not loaded on this page yet: fetch it instead of silently doing nothing
    if (!product) {
        try {
            product = await apiGet('/api/products/' + encodeURIComponent(productId));
            rememberProducts([product]);
        } catch (error) {
            showToast('Could not add this product right now. Please refresh the page and try again.', 'error');
            return;
        }
    }

    const controls = button && button.closest('.buy-controls');
    const select = controls && controls.querySelector('.pack');
    addProductToCart(product, Number(select && select.value) || 1);
}

// Quantity menu + Add to Cart button for one product.
// The menu only offers what can still be added, and shows how many are in the cart.
function buyControlsInnerHTML(product) {
    const stock = Number(product.stock) || 0;
    const inCart = cartQuantity(product.id);
    const remaining = remainingFor(product);
    const selectId = `qty-${product.id}-${Math.random().toString(36).slice(2, 7)}`;

    if (stock <= 0) {
        return `
            <label for="${selectId}">Quantity</label>
            <select id="${selectId}" class="pack" disabled><option>0</option></select>
            <button type="button" class="add-btn" disabled>Out of stock</button>`;
    }

    const inCartNote = inCart > 0
        ? `<p class="in-cart-note">✓ ${inCart} in your cart${remaining === 0 ? ' (maximum)' : ''} · <a href="cart.html">View cart</a></p>`
        : '';

    if (remaining === 0) {
        return `
            ${inCartNote}
            <label for="${selectId}">Quantity</label>
            <select id="${selectId}" class="pack" disabled><option>Max</option></select>
            <button type="button" class="add-btn in-cart-btn" onclick="location.href='cart.html'">Go to cart</button>`;
    }

    const options = Array.from({ length: remaining }, (_, i) =>
        `<option value="${i + 1}">${i + 1}</option>`
    ).join('');

    return `
        ${inCartNote}
        <label for="${selectId}">Quantity</label>
        <select id="${selectId}" class="pack">${options}</select>
        <button type="button" class="add-btn" onclick="addToCart(${product.id}, this)">${ICONS.bag} Add to cart</button>`;
}

function buyControlsHTML(product, extraClass = '') {
    return `<div class="buy-controls ${extraClass}" data-product-id="${product.id}">${buyControlsInnerHTML(product)}</div>`;
}

// Redraws the controls for one product (or all) after the cart changes
function refreshBuyControls(productId = null) {
    document.querySelectorAll('.buy-controls').forEach(box => {
        const id = Number(box.dataset.productId);
        if (productId !== null && id !== productId) return;
        const product = knownProducts.get(id);
        if (product) box.innerHTML = buyControlsInnerHTML(product);
    });
}

function updateCart() {
    let count = 0;

    cart.forEach(item => {
        count += item.quantity;
    });

    const counter = document.getElementById('cart-count');
    if (counter) {
        const previous = Number(counter.innerText) || 0;
        counter.innerText = count;
        counter.classList.toggle('is-empty', count === 0);

        // Small "bump" animation when something is added (not on page load)
        if (count > previous && counter.dataset.ready) {
            counter.classList.remove('bump');
            void counter.offsetWidth;          // restart the animation
            counter.classList.add('bump');
        }
        counter.dataset.ready = '1';
    }
}

// Called by the "Cart" button in the header
function showCart() {
    location.href = 'cart.html';
}


/* ---------- Home page: categories, search, product grid ---------- */

async function loadCategories() {
    const list = document.getElementById('categoryList');
    if (!list) return;

    try {
        const categories = await apiGet('/api/categories');

        list.innerHTML =
            `<button data-category="All" onclick="filterProducts('All')">All Products</button>` +
            categories.map(category =>
                `<button data-category="${escapeHTML(category)}">${escapeHTML(category)}</button>`
            ).join('');

        // Use listeners (not onclick text) so names like "Home & Kitchen" are safe
        list.querySelectorAll('button[data-category]').forEach(button => {
            button.onclick = () => filterProducts(button.dataset.category);
        });

        highlightCategory();
    } catch (error) {
        console.error(error);
    }
}

function highlightCategory() {
    document.querySelectorAll('#categoryList button').forEach(button => {
        button.classList.toggle('active', button.dataset.category === currentCategory);
    });
}

async function loadProducts() {
    const grid = document.getElementById('productGrid');
    const status = document.getElementById('productsStatus');
    if (!grid) return;

    status.textContent = 'Loading products...';
    status.className = 'products-status';
    grid.innerHTML = skeletonCardsHTML(8);

    const params = new URLSearchParams();
    if (currentCategory !== 'All') params.set('category', currentCategory);
    if (currentSearch) params.set('search', currentSearch);

    try {
        allProducts = await apiGet('/api/products' + (params.toString() ? '?' + params : ''));
        renderProducts();
    } catch (error) {
        console.error(error);
        allProducts = [];
        grid.innerHTML = '';
        status.textContent = location.protocol === 'file:'
            ? 'Could not load products. Start the server and open http://localhost:5000'
            : IS_LOCAL_SITE
                ? 'Could not load products. Please make sure the server and MySQL are running.'
                : 'Could not load products right now. Please refresh the page in a minute.';
        status.className = 'products-status error';
    }
}

function renderProducts() {
    const grid = document.getElementById('productGrid');
    const status = document.getElementById('productsStatus');

    if (allProducts.length === 0) {
        grid.innerHTML = '';
        status.textContent = currentSearch
            ? `No products found for "${currentSearch}".`
            : 'No products available in this category yet.';
        status.className = 'products-status empty';
        return;
    }

    let label = `Showing ${allProducts.length} product${allProducts.length === 1 ? '' : 's'}`;
    if (currentCategory !== 'All') label += ` in ${currentCategory}`;
    if (currentSearch) label += ` for "${currentSearch}"`;
    status.textContent = label;
    status.className = 'products-status';

    grid.innerHTML = sortProducts(allProducts).map(productCardHTML).join('');
}

// Order chosen in the "Sort by" menu (works on a copy, the API order is kept)
function sortProducts(products) {
    const select = document.getElementById('sortSelect');
    const mode = select ? select.value : 'featured';
    const list = [...products];

    if (mode === 'price-asc') list.sort((a, b) => a.price - b.price);
    if (mode === 'price-desc') list.sort((a, b) => b.price - a.price);
    if (mode === 'discount') list.sort((a, b) => discountPercent(b) - discountPercent(a));
    if (mode === 'name') list.sort((a, b) => String(a.name).localeCompare(String(b.name)));

    return list;
}

function setupSort() {
    const select = document.getElementById('sortSelect');
    if (select) select.addEventListener('change', renderProducts);
}

// Grey placeholder cards while products load
function skeletonCardsHTML(count) {
    return Array.from({ length: count }, () => `
        <div class="skeleton-card" aria-hidden="true">
            <div class="sk-image"></div>
            <div class="sk-line short"></div>
            <div class="sk-line mid"></div>
            <div class="sk-line short"></div>
            <div class="sk-line btn"></div>
        </div>`).join('');
}

// Home page extras that need the full catalogue: hero collage,
// product counts on the collection banners and "Today's top deals".
async function loadHomeExtras() {
    if (!document.getElementById('heroShowcase')) return;

    setupCollectionTiles();

    try {
        const products = await apiGet('/api/products');
        rememberProducts(products);
        const dealIds = renderTopDeals(products);
        renderHeroShowcase(products.filter(p => !dealIds.includes(p.id)));   // no repeats
        renderCollectionCounts(products);
    } catch (error) {
        console.error(error);   // the main product grid shows its own message
    }
}

// Shows the category's products in the main grid and scrolls to it
function shopCategory(category) {
    currentCategory = category;
    currentSearch = '';
    const search = document.getElementById('searchInput');
    if (search) search.value = '';
    highlightCategory();
    loadProducts();
    document.getElementById('products').scrollIntoView({ behavior: 'smooth' });
}

function setupCollectionTiles() {
    document.querySelectorAll('.collection-tile').forEach(tile => {
        tile.addEventListener('click', () => shopCategory(tile.dataset.category));
    });

    const seeAll = document.getElementById('seeAllDeals');
    if (seeAll) {
        seeAll.addEventListener('click', () => {
            document.getElementById('sortSelect').value = 'discount';
            shopCategory('All');
        });
    }
}

function renderCollectionCounts(products) {
    document.querySelectorAll('.js-count').forEach(el => {
        const count = products.filter(p => p.category === el.dataset.category).length;
        if (count > 0) el.textContent = `${count} product${count === 1 ? '' : 's'}`;
    });
}

// The 4 in-stock products with the biggest discounts. Returns their ids.
function renderTopDeals(products) {
    const section = document.getElementById('deals');
    const grid = document.getElementById('dealsGrid');
    if (!section || !grid) return [];

    const deals = products
        .filter(p => Number(p.stock) > 0 && discountPercent(p) > 0)
        .sort((a, b) => discountPercent(b) - discountPercent(a))
        .slice(0, 4);

    if (deals.length === 0) return [];
    grid.innerHTML = deals.map(productCardHTML).join('');
    section.hidden = false;
    return deals.map(p => p.id);
}

// Hero photo collage: the top-priced product from 4 different categories (filled once)
function renderHeroShowcase(products) {
    const box = document.getElementById('heroShowcase');
    if (!box || box.children.length || !products.length) return;

    const seen = new Set();
    const picks = [...products]
        .filter(p => Number(p.stock) > 0)
        .sort((a, b) => b.price - a.price)
        .filter(p => !seen.has(p.category) && seen.add(p.category))
        .slice(0, 4);

    box.innerHTML = picks.map(p => `
        <a class="hero-tile" href="product.html?id=${p.id}" title="${escapeHTML(p.name)}">
            <img src="${escapeHTML(imageUrl(p.image))}" alt="${escapeHTML(p.name)}"
                 onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;">
            <span class="hero-tile-price">${formatPrice(p.price)}</span>
        </a>`).join('');
}

function productCardHTML(product) {
    const discount = discountPercent(product);
    const stock = Number(product.stock) || 0;
    const link = `product.html?id=${product.id}`;
    rememberProducts([product]);

    let stockLabel = '';
    if (stock <= 0) stockLabel = '<p class="stock-label out">Out of stock</p>';
    else if (stock <= 5) stockLabel = `<p class="stock-label low">Only ${stock} left</p>`;

    return `
        <div class="product-card">
            ${discount ? `<span class="discount">${discount}% OFF</span>` : ''}
            <a href="${link}" class="product-image">
                <img src="${escapeHTML(imageUrl(product.image))}"
                     alt="${escapeHTML(product.name)}"
                     loading="lazy"
                     onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;">
            </a>
            <div class="product-info">
                <span class="category-name">${escapeHTML(product.category)}</span>
                <h3><a href="${link}">${escapeHTML(product.name)}</a></h3>
                <p class="description">${escapeHTML(product.description)}</p>
                <div class="price">
                    <strong>${formatPrice(product.price)}</strong>
                    ${discount ? `<del>${formatPrice(product.old_price)}</del>` : ''}
                </div>
                ${stockLabel}
                ${buyControlsHTML(product)}
            </div>
        </div>`;
}

// Called by the category buttons
function filterProducts(category) {
    currentCategory = category;
    highlightCategory();
    loadProducts();
}

function setupSearch() {
    const input = document.getElementById('searchInput');
    if (!input) return;

    const onHomePage = !!document.getElementById('productGrid');

    if (onHomePage) {
        // Search as you type (waits until typing pauses)
        let timer;
        input.addEventListener('input', () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                currentSearch = input.value.trim();
                loadProducts();
            }, 300);
        });

        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                document.getElementById('products').scrollIntoView({ behavior: 'smooth' });
            }
        });

        // Support links like index.html?search=shirt (from the product page)
        const fromUrl = new URLSearchParams(location.search).get('search');
        if (fromUrl) {
            input.value = fromUrl;
            currentSearch = fromUrl;
        }
    } else {
        // On other pages, pressing Enter searches on the home page
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && input.value.trim()) {
                location.href = 'index.html?search=' + encodeURIComponent(input.value.trim()) + '#products';
            }
        });
    }
}


/* ---------- Product details page (product.html) ---------- */

async function loadProductDetails() {
    const container = document.getElementById('productDetail');
    if (!container) return;

    const id = new URLSearchParams(location.search).get('id');
    if (!id) {
        container.innerHTML = notFoundHTML('No product selected.');
        return;
    }

    try {
        const product = await apiGet('/api/products/' + encodeURIComponent(id));
        document.title = product.name + ' - VISWA';
        rememberProducts([product]);
        container.innerHTML = productDetailHTML(product);

        loadRelatedProducts(product);
    } catch (error) {
        console.error(error);
        container.innerHTML = error.status === 404
            ? notFoundHTML('Sorry, this product does not exist or was removed.')
            : notFoundHTML('Could not load this product. Please make sure the server is running.');
    }
}

function notFoundHTML(message) {
    return `
        <div class="detail-message">
            <h2>Product not available</h2>
            <p>${escapeHTML(message)}</p>
            <a href="index.html#products" class="shop-btn">Back to shop</a>
        </div>`;
}

function productDetailHTML(product) {
    const discount = discountPercent(product);
    const stock = Number(product.stock) || 0;

    let stockText = `<span class="in-stock">In stock</span>`;
    if (stock <= 0) stockText = `<span class="out-stock">Out of stock</span>`;
    else if (stock <= 5) stockText = `<span class="low-stock">Only ${stock} left - order soon</span>`;

    return `
        <nav class="breadcrumb">
            <a href="index.html">Home</a> /
            <a href="index.html?category=${encodeURIComponent(product.category || 'All')}#products">${escapeHTML(product.category || 'Products')}</a> /
            <span>${escapeHTML(product.name)}</span>
        </nav>

        <div class="detail-layout">
            <div class="detail-image">
                ${discount ? `<span class="discount">${discount}% OFF</span>` : ''}
                <img src="${escapeHTML(imageUrl(product.image))}"
                     alt="${escapeHTML(product.name)}"
                     onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;">
            </div>

            <div class="detail-info">
                <span class="category-name">${escapeHTML(product.category)}</span>
                <h1>${escapeHTML(product.name)}</h1>

                <div class="price detail-price">
                    <strong>${formatPrice(product.price)}</strong>
                    ${discount ? `<del>${formatPrice(product.old_price)}</del>
                                  <span class="save">You save ${formatPrice(product.old_price - product.price)}</span>` : ''}
                </div>
                <p class="tax-note">Inclusive of all taxes</p>

                <p class="stock-line">${stockText}</p>

                <p class="detail-description">${escapeHTML(product.description)}</p>

                ${buyControlsHTML(product, 'detail-buy')}
                <p class="limit-note">You can order up to ${MAX_QTY_PER_ITEM} of each product per order.</p>

                <ul class="detail-perks">
                    <li>Cash on Delivery available</li>
                    <li>Easy 7-day returns</li>
                    <li>Free delivery on orders of ${formatPrice(FREE_DELIVERY_MIN)} or more</li>
                </ul>
            </div>
        </div>`;
}

async function loadRelatedProducts(product) {
    const section = document.getElementById('relatedSection');
    const grid = document.getElementById('productGridRelated');
    if (!section || !grid || !product.category) return;

    try {
        const products = await apiGet('/api/products?category=' + encodeURIComponent(product.category));
        const related = products.filter(p => p.id !== product.id).slice(0, 3);
        if (related.length === 0) return;

        grid.innerHTML = related.map(productCardHTML).join('');
        section.hidden = false;
    } catch (error) {
        console.error(error);
    }
}


/* ---------- Login / Register / Logout ---------- */

const TOKEN_KEY = 'viswa_token';
const USER_KEY = 'viswa_user';

function getToken() {
    try { return localStorage.getItem(TOKEN_KEY); } catch (error) { return null; }
}

// A damaged saved user (e.g. from an old version) counts as "not logged in" instead of
// stopping every page; the visitor simply logs in again.
function getUser() {
    try {
        const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
        return user && typeof user === 'object' ? user : null;
    } catch (error) {
        return null;
    }
}

function isLoggedIn() {
    return !!getToken();
}

function saveLogin(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearLogin() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
}

function logout() {
    clearLogin();
    showToast('You have been logged out');
    setTimeout(() => { location.href = 'index.html'; }, 600);
}

// Calls the API with JSON and the login token (if any).
// Throws an Error with the server's message when the request fails.
async function apiRequest(path, { method = 'GET', body } = {}) {
    const headers = {};
    const token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;

    let payload = body;
    if (body && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
    }

    const { response, data } = await fetchAPI(path, { method, headers, body: payload });

    if (!response.ok) {
        // Token expired or account removed -> log out locally
        if (response.status === 401 && token) {
            clearLogin();
            renderAuthArea();
        }
        const error = new Error(data.message || 'Something went wrong. Please try again');
        error.status = response.status;
        throw error;
    }
    return data;
}

// Header: "Login" when logged out, "Hi, Name | Logout" when logged in
function renderAuthArea() {
    const area = document.getElementById('authArea');
    if (!area) return;

    const user = getUser();
    let html;

    if (!user) {
        html = `<a href="login.html" class="header-link login-link">Login</a>`;
    } else {
        const firstName = escapeHTML(String(user.name).split(' ')[0]);
        html = `
            <span class="user-greeting">Hi, <strong>${firstName}</strong></span>
            ${user.role === 'admin' ? '<a href="admin.html" class="header-link admin-link">Admin</a>' : ''}
            <a href="orders.html" class="header-link">My Orders</a>
            <button type="button" class="header-link" onclick="logout()">Logout</button>`;
    }

    area.innerHTML = html;

    // Phones show the same account links inside the Menu panel
    const navAuth = document.getElementById('navAuth');
    if (navAuth) navAuth.innerHTML = html;
}

// Re-checks the saved login with the server (role changes, expired token)
async function refreshLogin() {
    if (!isLoggedIn()) return;
    try {
        const user = await apiRequest('/api/auth/me');
        localStorage.setItem(USER_KEY, JSON.stringify(user));
        renderAuthArea();
    } catch (error) {
        // apiRequest already cleared an invalid login
    }
}

// Where to go after login: ?redirect=checkout.html (only pages on this site)
function getRedirectTarget() {
    const target = new URLSearchParams(location.search).get('redirect') || 'index.html';
    return /^[a-zA-Z0-9_-]+\.html([?#].*)?$/.test(target) ? target : 'index.html';
}

function showFormMessage(text, type = 'error') {
    const box = document.getElementById('formMessage');
    if (!box) return;
    box.textContent = text;
    box.className = 'form-message ' + type;
    box.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function setupPasswordToggles() {
    document.querySelectorAll('.toggle-password').forEach(button => {
        button.addEventListener('click', () => {
            const input = button.parentElement.querySelector('input');
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.textContent = show ? 'Hide' : 'Show';
            button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        });
    });
}

function setupAuthForms() {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    if (!loginForm && !registerForm) return;

    // Already logged in? No need to see these pages.
    if (isLoggedIn()) {
        location.href = getRedirectTarget();
        return;
    }

    setupPasswordToggles();

    // Keep ?redirect=... when switching between Login and Register
    const switchLink = document.getElementById('switchLink');
    if (switchLink && location.search) switchLink.href += location.search;

    if (loginForm) {
        loginForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const email = loginForm.email.value.trim();
            const password = loginForm.password.value;

            if (!email || !password) {
                return showFormMessage('Please enter your email and password');
            }

            await submitAuthForm(loginForm, '/api/auth/login', { email, password });
        });
    }

    if (registerForm) {
        registerForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const name = registerForm.name.value.trim();
            const email = registerForm.email.value.trim();
            const phone = registerForm.phone.value.trim();
            const password = registerForm.password.value;
            const confirmPassword = registerForm.confirmPassword.value;

            if (name.length < 2) return showFormMessage('Please enter your full name');
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showFormMessage('Please enter a valid email address');
            if (phone && !/^[6-9]\d{9}$/.test(phone)) return showFormMessage('Please enter a valid 10-digit mobile number');
            if (password.length < 6) return showFormMessage('Password must be at least 6 characters');
            if (password !== confirmPassword) return showFormMessage('Passwords do not match');

            await submitAuthForm(registerForm, '/api/auth/register', { name, email, phone, password });
        });
    }
}

async function submitAuthForm(form, path, body) {
    const button = form.querySelector('button[type="submit"]');
    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = 'Please wait...';

    try {
        const data = await apiRequest(path, { method: 'POST', body });
        saveLogin(data.token, data.user);
        showFormMessage(data.message + '. Redirecting...', 'success');
        setTimeout(() => { location.href = getRedirectTarget(); }, 700);
    } catch (error) {
        showFormMessage(error.message);
        button.disabled = false;
        button.textContent = originalText;
    }
}


/* ---------- Cart page, Checkout, My Orders ---------- */

// FREE_DELIVERY_MIN, DELIVERY_FEE and MAX_QTY_PER_ITEM are defined at the top
// of this file and loaded from the server (/api/config).

function cartTotals() {
    const itemsTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const shipping = itemsTotal === 0 || itemsTotal >= FREE_DELIVERY_MIN ? 0 : DELIVERY_FEE;
    return { itemsTotal, shipping, total: itemsTotal + shipping };
}

// Updates saved cart items with the latest name, price, image and stock.
// Returns messages about anything that changed (removed / reduced items).
async function syncCartWithServer() {
    if (cart.length === 0) return [];

    const products = await apiGet('/api/products');
    const notices = [];

    cart = cart.filter(item => {
        const product = products.find(p => p.id === item.id);
        if (!product) {
            notices.push(`"${item.name}" is no longer available and was removed.`);
            return false;
        }

        const stock = Number(product.stock) || 0;
        if (stock <= 0) {
            notices.push(`"${product.name}" is out of stock and was removed.`);
            return false;
        }

        const maxAllowed = Math.min(stock, MAX_QTY_PER_ITEM);
        if (item.quantity > maxAllowed) {
            notices.push(`Only ${maxAllowed} of "${product.name}" can be ordered, so the quantity was reduced.`);
            item.quantity = maxAllowed;
        }

        item.name = product.name;
        item.price = Number(product.price);
        item.image = product.image;
        item.stock = stock;
        return true;
    });

    saveCart();
    return notices;
}

function noticesHTML(notices) {
    if (!notices.length) return '';
    return `<div class="form-message error">${notices.map(escapeHTML).join('<br>')}</div>`;
}

/* ----- cart.html ----- */

async function setupCartPage() {
    const page = document.getElementById('cartPage');
    if (!page) return;

    try {
        const notices = await syncCartWithServer();
        renderCartPage(notices);
    } catch (error) {
        console.error(error);
        renderCartPage([]);   // still show the saved cart if the server is down
    }
}

// "Add ₹201 more for FREE delivery" with a progress bar
function deliveryProgressHTML(itemsTotal) {
    const moreForFree = FREE_DELIVERY_MIN - itemsTotal;
    if (moreForFree <= 0) {
        return `<div class="delivery-progress unlocked"><p>🎉 You've unlocked FREE delivery</p></div>`;
    }
    const percent = Math.min(100, Math.round((itemsTotal / FREE_DELIVERY_MIN) * 100));
    return `
        <div class="delivery-progress">
            <p>Add <strong>${formatPrice(moreForFree)}</strong> more for FREE delivery</p>
            <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
        </div>`;
}

function renderCartPage(notices = []) {
    const page = document.getElementById('cartPage');
    document.body.classList.toggle('has-checkout-bar', cart.length > 0);

    if (cart.length === 0) {
        page.innerHTML = `
            ${noticesHTML(notices)}
            <div class="empty-state">
                ${ICONS.bag.replace('class="icon"', 'class="icon empty-icon"')}
                <h2>Your cart is empty</h2>
                <p>Looks like you haven't added anything yet. Explore our products and find something you love.</p>
                <a href="index.html#products" class="shop-btn">Start shopping</a>
            </div>`;
        return;
    }

    const { itemsTotal, shipping, total } = cartTotals();
    const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

    page.innerHTML = `
        ${noticesHTML(notices)}
        <div class="cart-layout">
            <div class="cart-items">
                ${cart.map(item => {
                    const maxAllowed = Math.min(item.stock ?? MAX_QTY_PER_ITEM, MAX_QTY_PER_ITEM);
                    return `
                    <div class="cart-item">
                        <a href="product.html?id=${item.id}" class="cart-item-image">
                            <img src="${escapeHTML(imageUrl(item.image))}" alt="${escapeHTML(item.name)}"
                                 onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;">
                        </a>
                        <div class="cart-item-info">
                            <a href="product.html?id=${item.id}" class="cart-item-name">${escapeHTML(item.name)}</a>
                            <p class="cart-item-price">${formatPrice(item.price)} each</p>
                            <div class="qty-control">
                                <button type="button" aria-label="Decrease quantity"
                                        onclick="changeCartQuantity(${item.id}, -1)"
                                        ${item.quantity <= 1 ? 'disabled' : ''}>−</button>
                                <span>${item.quantity}</span>
                                <button type="button" aria-label="Increase quantity"
                                        onclick="changeCartQuantity(${item.id}, 1)"
                                        ${item.quantity >= maxAllowed ? 'disabled' : ''}>+</button>
                            </div>
                            ${item.quantity >= maxAllowed
                                ? `<small class="qty-note">Maximum ${maxAllowed} per order${maxAllowed < MAX_QTY_PER_ITEM ? ' (stock limit)' : ''}</small>`
                                : ''}
                        </div>
                        <div class="cart-item-right">
                            <strong>${formatPrice(item.price * item.quantity)}</strong>
                            <button type="button" class="remove-btn" onclick="removeFromCart(${item.id})">${ICONS.trash} Remove</button>
                        </div>
                    </div>`;
                }).join('')}
            </div>

            <aside class="checkout-box summary-box">
                <h2>Order summary</h2>
                ${deliveryProgressHTML(itemsTotal)}
                <div class="summary-row"><span>Items (${itemCount})</span><span>${formatPrice(itemsTotal)}</span></div>
                <div class="summary-row"><span>Delivery</span><span>${shipping ? formatPrice(shipping) : '<span class="free">FREE</span>'}</span></div>
                <div class="summary-row summary-total"><span>Total</span><span>${formatPrice(total)}</span></div>
                <button type="button" class="add-btn" onclick="goToCheckout()">Proceed to checkout →</button>
                <a href="index.html#products" class="continue-link">← Continue shopping</a>
                <ul class="summary-perks">
                    <li>Pay in cash when your order arrives</li>
                    <li>Easy 7-day returns</li>
                </ul>
            </aside>
        </div>

        <div class="mobile-checkout-bar">
            <div>
                <small>Total (${itemCount} item${itemCount === 1 ? '' : 's'})</small>
                <strong>${formatPrice(total)}</strong>
            </div>
            <button type="button" class="add-btn" onclick="goToCheckout()">Checkout →</button>
        </div>`;
}

function changeCartQuantity(productId, change) {
    const item = cart.find(i => i.id === productId);
    if (!item) return;

    const maxAllowed = Math.min(item.stock ?? MAX_QTY_PER_ITEM, MAX_QTY_PER_ITEM);
    const newQuantity = item.quantity + change;

    if (newQuantity < 1) return;
    if (newQuantity > maxAllowed) {
        showToast(`You can order at most ${maxAllowed} of "${item.name}"`, 'error');
        return;
    }

    item.quantity = newQuantity;
    saveCart();
    renderCartPage();
}

function removeFromCart(productId) {
    const item = cart.find(i => i.id === productId);
    cart = cart.filter(i => i.id !== productId);
    saveCart();
    renderCartPage();
    if (item) showToast(`${item.name} removed from cart`);
}

function goToCheckout() {
    if (!isLoggedIn()) {
        showToast('Please log in to place your order');
        setTimeout(() => { location.href = 'login.html?redirect=checkout.html'; }, 700);
        return;
    }
    location.href = 'checkout.html';
}

/* ----- checkout.html ----- */

let savedAddresses = [];        // the customer's saved addresses (default first)
let selectedAddressId = null;   // a saved address chosen for this order, or null = the form
let editingAddressId = null;    // a saved address being edited in the form
let sharedLocation = null;      // { latitude, longitude, accuracy } from "Use my current location"

const ADDRESS_FIELDS = ['customer_name', 'phone', 'house_no', 'street', 'landmark', 'city', 'district', 'state', 'pincode'];

// One-line address, e.g. "No. 12, MG Road, Chennai, Tamil Nadu - 600040"
function addressText(a) {
    const street = a.street ?? a.address;
    const district = a.district && a.district.toLowerCase() !== String(a.city).toLowerCase() ? a.district : '';
    return [a.house_no, street, a.landmark, a.city, district, a.state]
        .filter(Boolean).join(', ') + (a.pincode ? ' - ' + a.pincode : '');
}

// "View on map" link for a saved / shared location (numbers only, so safe in HTML)
function mapLinkHTML(latitude, longitude, label = 'View location on map') {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (latitude === null || latitude === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) return '';
    return `<a class="map-link" href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noopener">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>${escapeHTML(label)}</a>`;
}

function selectedPaymentMethod() {
    const checked = document.querySelector('#checkoutForm input[name="payment"]:checked');
    return checked ? checked.value : 'cod';
}

// Same rules as the server (backend/controllers/addresscontroller.js)
function checkAddress(details) {
    if (details.customer_name.length < 2) return 'Please enter the full name for delivery';
    if (!/^[6-9]\d{9}$/.test(details.phone)) return 'Please enter a valid 10-digit mobile number';
    if (details.house_no.length < 1) return 'Please enter the house / flat number and building';
    if (details.street.length < 3) return 'Please enter the street and area';
    if (details.city.length < 2) return 'Please enter your city or town';
    if (details.district.length < 2) return 'Please enter your district';
    if (!details.state) return 'Please choose your state';
    if (!/^[1-9]\d{5}$/.test(details.pincode)) return 'Please enter a valid 6-digit PIN code';
    return null;
}

function readAddressForm() {
    const form = document.getElementById('checkoutForm');
    const details = {};
    ADDRESS_FIELDS.forEach(name => { details[name] = form[name].value.trim().replace(/\s+/g, ' '); });
    details.phone = details.phone.replace(/[\s-]/g, '');
    details.latitude = sharedLocation ? sharedLocation.latitude : null;
    details.longitude = sharedLocation ? sharedLocation.longitude : null;
    return details;
}

// A saved address -> the fields the order API expects
function savedToOrderDetails(a) {
    return {
        customer_name: a.full_name, phone: a.phone, house_no: a.house_no, street: a.street,
        landmark: a.landmark || '', city: a.city, district: a.district, state: a.state,
        pincode: a.pincode, latitude: a.latitude, longitude: a.longitude
    };
}

// The address this order will go to (a saved one, or the form)
function currentDeliveryDetails() {
    if (selectedAddressId !== null) {
        const saved = savedAddresses.find(a => a.id === selectedAddressId);
        if (saved) return savedToOrderDetails(saved);
    }
    return readAddressForm();
}

async function setupCheckoutPage() {
    const form = document.getElementById('checkoutForm');
    if (!form) return;

    if (!isLoggedIn()) {
        location.replace('login.html?redirect=checkout.html');
        return;
    }
    if (cart.length === 0) {
        location.replace('cart.html');
        return;
    }

    const user = getUser() || {};
    document.getElementById('accountLine').innerHTML = `
        <span class="account-avatar" aria-hidden="true">${escapeHTML(String(user.name || '?').charAt(0).toUpperCase())}</span>
        <span>Ordering as <strong>${escapeHTML(user.name || '')}</strong><br><small>${escapeHTML(user.email || '')}</small></span>`;

    // State list
    form.state.innerHTML = '<option value="">Choose state</option>' +
        INDIAN_STATES.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('');

    clearAddressForm();
    setupLocationButton();
    setupPaymentOptions();

    document.getElementById('cancelAddressEdit').addEventListener('click', () => {
        selectAddress((savedAddresses.find(a => a.is_default) || savedAddresses[0]).id);
    });
    form.pincode.addEventListener('input', () => { form.pincode.value = form.pincode.value.replace(/\D/g, ''); });
    form.phone.addEventListener('input', () => { form.phone.value = form.phone.value.replace(/\D/g, ''); });
    form.addEventListener('input', (event) => {
        if (event.target.name !== 'payment') updateDeliverySummary();
    });
    form.addEventListener('change', updateDeliverySummary);

    try {
        const notices = await syncCartWithServer();
        if (cart.length === 0) {
            location.replace('cart.html');
            return;
        }
        if (notices.length) showFormMessage(notices.join(' '));
    } catch (error) {
        console.error(error);
    }

    renderCheckoutSummary();
    await loadSavedAddresses();

    form.addEventListener('submit', placeOrderFromCheckout);
}

/* Saved addresses */

async function loadSavedAddresses() {
    try {
        savedAddresses = await apiRequest('/api/addresses');
    } catch (error) {
        if (error.status === 401) {
            location.href = 'login.html?redirect=checkout.html';
            return;
        }
        savedAddresses = [];   // still possible to type an address
    }

    if (savedAddresses.length > 0) {
        selectAddress((savedAddresses.find(a => a.is_default) || savedAddresses[0]).id);
    } else {
        showAddressForm(null);
    }
}

function renderAddressList() {
    const list = document.getElementById('addressList');
    list.hidden = savedAddresses.length === 0;

    list.innerHTML = savedAddresses.map(a => `
        <div class="address-card ${a.id === selectedAddressId ? 'selected' : ''}">
            <label class="address-pick">
                <input type="radio" name="savedAddress" value="${a.id}"
                       ${a.id === selectedAddressId ? 'checked' : ''} onchange="selectAddress(${a.id})">
                <span>
                    <strong>${escapeHTML(a.full_name)}</strong>
                    ${a.is_default ? '<span class="tag">Default</span>' : ''}
                    <span class="address-text">${escapeHTML(addressText(a))}</span>
                    <span class="address-phone">Mobile: ${escapeHTML(a.phone)}</span>
                    ${a.latitude !== null ? '<span class="address-located">✓ Map location saved</span>' : ''}
                </span>
            </label>
            <div class="address-actions">
                <button type="button" class="link-btn" onclick="showAddressForm(${a.id})">Edit</button>
                <button type="button" class="link-btn danger" onclick="deleteSavedAddress(${a.id})">Delete</button>
            </div>
        </div>`).join('') + `
        <button type="button" class="add-address-btn ${selectedAddressId === null && editingAddressId === null ? 'selected' : ''}"
                onclick="showAddressForm(null)">
            <span aria-hidden="true">+</span> Deliver to a new address
        </button>`;
}

function selectAddress(id) {
    selectedAddressId = id;
    editingAddressId = null;
    document.getElementById('addressForm').hidden = true;
    renderAddressList();
    updateDeliverySummary();
}

// id = null -> new address; otherwise edit that saved address
function showAddressForm(id) {
    selectedAddressId = null;
    editingAddressId = id;
    clearAddressForm();

    const form = document.getElementById('checkoutForm');
    const saved = id !== null ? savedAddresses.find(a => a.id === id) : null;

    if (saved) {
        const values = savedToOrderDetails(saved);
        ADDRESS_FIELDS.forEach(name => { form[name].value = values[name] || ''; });
        if (saved.latitude !== null) {
            setSharedLocation({ latitude: Number(saved.latitude), longitude: Number(saved.longitude), accuracy: null });
        }
    }

    const hasList = savedAddresses.length > 0;
    document.getElementById('addressFormHead').hidden = !hasList;
    document.getElementById('addressFormTitle').textContent = saved ? 'Edit address' : 'New address';
    document.getElementById('saveAddressLabel').textContent = saved
        ? 'Update this saved address'
        : 'Save this address for faster checkout next time';
    document.getElementById('addressForm').hidden = false;

    renderAddressList();
    updateDeliverySummary();
    if (hasList) form[saved ? 'house_no' : 'customer_name'].focus();
}

function clearAddressForm() {
    const form = document.getElementById('checkoutForm');
    const user = getUser() || {};
    ADDRESS_FIELDS.forEach(name => { form[name].value = ''; });
    form.customer_name.value = user.name || '';
    form.phone.value = user.phone || '';
    form.querySelector('#saveAddress').checked = true;
    setSharedLocation(null);
}

async function deleteSavedAddress(id) {
    const saved = savedAddresses.find(a => a.id === id);
    if (!saved || !confirm(`Delete this address?\n\n${addressText(saved)}`)) return;

    try {
        await apiRequest(`/api/addresses/${id}`, { method: 'DELETE' });
        showToast('Address deleted');
        selectedAddressId = null;
        editingAddressId = null;
        await loadSavedAddresses();
    } catch (error) {
        showToast(error.message, 'error');
    }
}

/* Current location */

function setupLocationButton() {
    document.getElementById('locationBtn').addEventListener('click', () => {
        const status = document.getElementById('locationStatus');
        const button = document.getElementById('locationBtn');

        if (!('geolocation' in navigator)) {
            status.textContent = 'Your browser cannot share location. Please type your address.';
            return;
        }
        if (!window.isSecureContext) {
            status.textContent = 'Location sharing needs a secure (https) website. Please type your address.';
            return;
        }

        button.disabled = true;
        status.textContent = 'Finding your location... (allow location access if your browser asks)';

        navigator.geolocation.getCurrentPosition(
            (position) => {
                button.disabled = false;
                setSharedLocation({
                    latitude: Number(position.coords.latitude.toFixed(7)),
                    longitude: Number(position.coords.longitude.toFixed(7)),
                    accuracy: Math.round(position.coords.accuracy)
                });
                updateDeliverySummary();
            },
            (error) => {
                button.disabled = false;
                status.textContent = error.code === 1
                    ? 'Location access was blocked. You can allow it in your browser settings, or just type your address.'
                    : 'Could not find your location right now. Please try again or type your address.';
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
        );
    });
}

function setSharedLocation(location) {
    sharedLocation = location;
    const box = document.getElementById('locationBox');
    const status = document.getElementById('locationStatus');
    if (!box) return;

    box.classList.toggle('shared', Boolean(location));
    document.querySelector('#locationBtn span').textContent = location ? 'Update my location' : 'Use my current location';

    if (!location) {
        status.textContent = 'Optional · helps the delivery person find you faster';
        return;
    }

    status.innerHTML = `
        <strong>✓ Location shared</strong>${location.accuracy ? ` (accurate to about ${location.accuracy} m)` : ''}
        · ${mapLinkHTML(location.latitude, location.longitude, 'Check on map')}
        · <button type="button" class="link-btn" onclick="setSharedLocation(null); updateDeliverySummary();">Remove</button>
        <br><small>Please still fill in your house number and street below.</small>`;
}

/* Payment choice */

function setupPaymentOptions() {
    const upiOption = document.getElementById('upiOption');
    if (!UPI_SETTINGS.enabled) {
        upiOption.classList.add('disabled');
        upiOption.querySelector('input').disabled = true;
        document.getElementById('upiHint').textContent = 'Not available right now - please choose Cash on Delivery';
    }

    const highlight = () => {
        document.querySelectorAll('#checkoutForm .payment-option').forEach(option => {
            option.classList.toggle('selected', option.querySelector('input').checked);
        });
        renderCheckoutSummary();
    };
    document.querySelectorAll('#checkoutForm input[name="payment"]').forEach(input => {
        input.addEventListener('change', highlight);
    });
    highlight();
}

function placeOrderButtonText(total) {
    return selectedPaymentMethod() === 'upi'
        ? `Continue to pay · ${formatPrice(total)}`
        : `Place order · ${formatPrice(total)}`;
}

/* Place the order */

async function placeOrderFromCheckout(event) {
    event.preventDefault();

    const usingForm = selectedAddressId === null;
    const details = currentDeliveryDetails();
    const problem = checkAddress(details);
    if (problem) {
        if (!usingForm) showAddressForm(selectedAddressId);
        return showFormMessage(problem);
    }

    const paymentMethod = selectedPaymentMethod();
    const button = document.getElementById('placeOrderBtn');
    button.disabled = true;
    button.textContent = 'Placing your order...';

    try {
        // Save or update the address first (if the customer asked to)
        if (usingForm && document.getElementById('saveAddress').checked) {
            const body = { ...details, full_name: details.customer_name };
            try {
                await apiRequest(editingAddressId !== null ? `/api/addresses/${editingAddressId}` : '/api/addresses', {
                    method: editingAddressId !== null ? 'PUT' : 'POST',
                    body
                });
            } catch (error) {
                if (error.status === 400 || error.status === 401) throw error;
                console.warn('Address not saved:', error.message);   // the order can still go ahead
            }
        }

        const result = await apiRequest('/api/orders', {
            method: 'POST',
            body: {
                ...details,
                payment_method: paymentMethod,
                items: cart.map(item => ({ id: item.id, quantity: item.quantity }))
            }
        });

        cart = [];
        saveCart();
        location.href = `orders.html?placed=${result.orderId}&total=${result.totalAmount}` +
            (paymentMethod === 'upi' ? '&pay=upi' : '');
    } catch (error) {
        if (error.status === 401) {
            location.href = 'login.html?redirect=checkout.html';
            return;
        }
        showFormMessage(error.message);
        button.disabled = false;

        // Stock may have changed: refresh the summary (also resets the button text)
        renderCheckoutSummary();
        syncCartWithServer().then(renderCheckoutSummary).catch(() => {});
    }
}

function renderCheckoutSummary() {
    const box = document.getElementById('checkoutSummary');
    if (!box) return;

    const { itemsTotal, shipping, total } = cartTotals();

    // Show the amount on the button so customers know exactly what they will pay
    const button = document.getElementById('placeOrderBtn');
    if (button && !button.disabled) button.textContent = placeOrderButtonText(total);

    box.innerHTML = `
        <h2>Order summary</h2>
        <div class="summary-items">
            ${cart.map(item => `
                <div class="summary-item">
                    <img src="${escapeHTML(imageUrl(item.image))}" alt=""
                         onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;">
                    <span class="summary-item-name">${escapeHTML(item.name)} <small>× ${item.quantity}</small></span>
                    <span>${formatPrice(item.price * item.quantity)}</span>
                </div>`).join('')}
        </div>
        <div class="summary-row"><span>Items (${cart.reduce((n, item) => n + item.quantity, 0)})</span><span>${formatPrice(itemsTotal)}</span></div>
        <div class="summary-row"><span>Delivery</span><span>${shipping ? formatPrice(shipping) : '<span class="free">FREE</span>'}</span></div>
        <div class="summary-row summary-total"><span>Total to pay</span><span>${formatPrice(total)}</span></div>
        <div class="summary-deliver" id="summaryDeliver"></div>
        <a href="cart.html" class="continue-link">← Edit cart</a>`;

    updateDeliverySummary();
}

// "Delivering to" + "Paying by" lines under the summary
function updateDeliverySummary() {
    const box = document.getElementById('summaryDeliver');
    const form = document.getElementById('checkoutForm');
    if (!box || !form) return;

    const d = currentDeliveryDetails();
    const hasAddress = d.house_no && d.street && d.city;
    const method = selectedPaymentMethod();

    box.innerHTML = `
        <div>
            <span class="summary-label">Delivering to</span>
            ${hasAddress
                ? `<strong>${escapeHTML(d.customer_name)}</strong>${d.phone ? ' · ' + escapeHTML(d.phone) : ''}<br>${escapeHTML(addressText({ ...d }))}
                   ${d.latitude !== null && d.latitude !== undefined && d.latitude !== '' ? '<br><small class="located">✓ Location shared</small>' : ''}`
                : '<span class="muted">Enter your delivery address</span>'}
        </div>
        <div>
            <span class="summary-label">Paying by</span>
            <strong>${method === 'upi' ? 'Google Pay / UPI' : 'Cash on Delivery'}</strong>
            <small class="muted">${method === 'upi' ? 'Pay right after placing the order' : 'Pay in cash when it arrives'}</small>
        </div>`;
}

/* ----- orders.html ----- */

let myOrders = [];

async function setupOrdersPage() {
    const page = document.getElementById('ordersPage');
    if (!page) return;

    if (!isLoggedIn()) {
        location.replace('login.html?redirect=orders.html');
        return;
    }

    const params = new URLSearchParams(location.search);
    const placedId = params.get('placed');
    const payByUpi = params.get('pay') === 'upi';

    if (placedId) {
        const banner = document.getElementById('orderSuccess');
        const total = params.get('total');
        banner.innerHTML = `
            ${ICONS.check.replace('class="icon"', 'class="icon success-icon"')}
            <h2>Thank you! Your order has been placed.</h2>
            <p>Order <strong>#${escapeHTML(placedId)}</strong>
               ${total ? (payByUpi
                    ? ` · Please complete your payment of <strong>${formatPrice(total)}</strong> with Google Pay / UPI`
                    : ` · Pay <strong>${formatPrice(total)}</strong> in cash on delivery`) : ''}</p>
            <p class="next-steps">${payByUpi
                ? 'Your order is reserved. We start preparing it once your payment is confirmed.'
                : "We'll prepare it right away. You can follow its progress below."}</p>
            ${payByUpi ? `<button type="button" class="add-btn pay-now-btn" onclick="openPayPanel(${Number(placedId)})">Pay now with Google Pay / UPI</button>` : ''}`;
        banner.hidden = false;
    }

    await loadMyOrders();

    // Coming from checkout with UPI: open the payment screen straight away
    if (payByUpi && placedId) {
        const order = myOrders.find(o => o.id === Number(placedId));
        if (order && canPayOrder(order)) openPayPanel(order.id);
    }
}

async function loadMyOrders() {
    const page = document.getElementById('ordersPage');

    try {
        const orders = await apiRequest('/api/orders/my');
        myOrders = orders;

        if (orders.length === 0) {
            page.innerHTML = `
                <div class="empty-state">
                    ${ICONS.box.replace('class="icon"', 'class="icon empty-icon"')}
                    <h2>No orders yet</h2>
                    <p>When you place an order, it will appear here so you can follow its progress.</p>
                    <a href="index.html#products" class="shop-btn">Start shopping</a>
                </div>`;
            return;
        }

        page.innerHTML = orders.map(orderCardHTML).join('');
    } catch (error) {
        if (error.status === 401) {
            location.href = 'login.html?redirect=orders.html';
            return;
        }
        page.innerHTML = `<p class="products-status error">${escapeHTML(error.message)}</p>`;
    }
}

// A UPI order that still needs (or needs a corrected) payment
function canPayOrder(order) {
    return order.payment_method === 'UPI / Google Pay' &&
        order.status !== 'Cancelled' &&
        ['Awaiting payment', 'Failed'].includes(order.payment_status);
}

// Coloured label for a payment status, e.g. "Paid", "Verifying"
function paymentBadgeHTML(status) {
    const value = status || 'Pay on delivery';
    const slug = value.toLowerCase().replace(/[^a-z]+/g, '-');
    return `<span class="pay-badge pay-${escapeHTML(slug)}">${escapeHTML(value)}</span>`;
}

// What the customer should know about the payment
function paymentNoteText(order) {
    switch (order.payment_status) {
        case 'Awaiting payment': return 'Payment not received yet. Tap "Pay now" to pay with Google Pay / UPI.';
        case 'Verifying': return "We're checking your UPI payment. This usually takes a few hours.";
        case 'Failed': return "We couldn't find this payment. Please check the UPI transaction ID and send it again.";
        case 'Refund due': return 'Your payment will be refunded to the same UPI account.';
        case 'Refunded': return 'Your payment has been refunded.';
        default: return '';
    }
}

function orderCardHTML(order) {
    const date = new Date(order.created_at).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
    });
    const note = paymentNoteText(order);

    return `
        <article class="order-card">
            <div class="order-head">
                <div>
                    <h3>Order #${order.id}</h3>
                    <p>${escapeHTML(date)}</p>
                </div>
                <span class="status-badge status-${escapeHTML(order.status.toLowerCase())}">${escapeHTML(order.status)}</span>
            </div>

            ${orderTrackHTML(order.status)}

            <div class="order-items">
                ${order.items.map(item => `
                    <div class="order-item">
                        <img src="${escapeHTML(imageUrl(item.image))}" alt=""
                             onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;">
                        <span class="order-item-name">
                            ${item.product_id
                                ? `<a href="product.html?id=${item.product_id}">${escapeHTML(item.product_name)}</a>`
                                : escapeHTML(item.product_name)}
                            <small>${formatPrice(item.price)} × ${item.quantity}</small>
                        </span>
                        <strong>${formatPrice(item.price * item.quantity)}</strong>
                    </div>`).join('')}
            </div>

            <div class="order-payment">
                <div>
                    <span class="summary-label">Payment</span>
                    <strong>${escapeHTML(order.payment_method)}</strong>
                    ${paymentBadgeHTML(order.payment_status)}
                    ${order.upi_ref ? `<small class="utr">UPI transaction ID: ${escapeHTML(order.upi_ref)}</small>` : ''}
                    ${note ? `<small class="pay-note">${escapeHTML(note)}</small>` : ''}
                </div>
                ${canPayOrder(order)
                    ? `<button type="button" class="add-btn pay-now-btn" onclick="openPayPanel(${order.id})">Pay now · ${formatPrice(order.total_amount)}</button>`
                    : ''}
            </div>

            <div class="order-foot">
                <div class="order-address">
                    <strong>Deliver to:</strong> ${escapeHTML(order.customer_name)}, ${escapeHTML(order.phone)}<br>
                    ${escapeHTML(addressText(order))}
                    ${mapLinkHTML(order.latitude, order.longitude)}
                </div>
                <div class="order-total">
                    ${Number(order.shipping_fee) > 0 ? `<small>incl. ${formatPrice(order.shipping_fee)} delivery</small>` : '<small>Free delivery</small>'}
                    <span>Total: <strong>${formatPrice(order.total_amount)}</strong></span>
                    ${order.status === 'Pending'
                        ? `<button type="button" class="remove-btn" onclick="cancelMyOrder(${order.id})">Cancel order</button>`
                        : ''}
                </div>
            </div>
        </article>`;
}

// Placed -> Processing -> Shipped -> Delivered (not shown for cancelled orders)
function orderTrackHTML(status) {
    const steps = ['Pending', 'Processing', 'Shipped', 'Delivered'];
    const labels = ['Placed', 'Processing', 'Shipped', 'Delivered'];
    const current = steps.indexOf(status);
    if (current === -1) return '';

    return `
        <ol class="order-track" aria-label="Order progress">
            ${labels.map((label, i) => `<li class="${i <= current ? 'reached' : ''}">${label}</li>`).join('')}
        </ol>`;
}

async function cancelMyOrder(orderId) {
    if (!confirm(`Cancel order #${orderId}? This cannot be undone.`)) return;

    try {
        const result = await apiRequest(`/api/orders/${orderId}/cancel`, { method: 'PUT' });
        showToast(result.message);
        loadMyOrders();
    } catch (error) {
        showToast(error.message, 'error');
    }
}

/* ----- Google Pay / UPI payment screen ----- */

// upi://pay link understood by Google Pay, PhonePe, Paytm, BHIM and bank apps
function upiPayLink(order) {
    const params = [
        'pa=' + encodeURIComponent(UPI_SETTINGS.upiId).replace(/%40/g, '@'),
        'pn=' + encodeURIComponent(UPI_SETTINGS.payeeName || 'VISWA'),
        'am=' + Number(order.total_amount).toFixed(2),
        'cu=INR',
        'tn=' + encodeURIComponent('VISWA order #' + order.id)
    ];
    return 'upi://pay?' + params.join('&');
}

function openPayPanel(orderId) {
    const order = myOrders.find(o => o.id === orderId);
    if (!order) return;

    if (!UPI_SETTINGS.enabled) {
        showToast('UPI payment is not available right now. Please contact the shop', 'error');
        return;
    }

    closePayPanel();
    const link = upiPayLink(order);

    let qr = '';
    try {
        if (window.QRCode) qr = QRCode.toSVG(link, { size: 210 });
    } catch (error) {
        console.error(error);
    }

    const panel = document.createElement('div');
    panel.id = 'payPanel';
    panel.className = 'pay-overlay';
    panel.innerHTML = `
        <div class="pay-sheet" role="dialog" aria-modal="true" aria-labelledby="payTitle">
            <button type="button" class="pay-close" onclick="closePayPanel()" aria-label="Close">×</button>

            <p class="pay-eyebrow">Order #${order.id} · Google Pay / UPI</p>
            <h2 id="payTitle">Pay ${formatPrice(order.total_amount)}</h2>
            <p class="pay-to">to <strong>${escapeHTML(UPI_SETTINGS.payeeName)}</strong></p>

            <a class="gpay-btn" href="${escapeHTML(link)}">
                <span class="upi-icon" aria-hidden="true">UPI</span> Pay with Google Pay / UPI app
            </a>
            <p class="pay-or"><span>or scan the QR code</span></p>

            ${qr ? `<div class="pay-qr">${qr}<small>Scan with Google Pay, PhonePe, Paytm or any UPI app</small></div>` : ''}

            <div class="pay-upi-id">
                <span>UPI ID: <strong>${escapeHTML(UPI_SETTINGS.upiId)}</strong></span>
                <button type="button" class="link-btn" onclick="copyUpiId(this)">Copy</button>
            </div>

            <form class="utr-form" id="utrForm" novalidate>
                <label for="utrInput">After paying, enter the <strong>UPI transaction ID</strong> (12-digit UTR / reference number) from your payment receipt</label>
                <input type="text" id="utrInput" inputmode="numeric" maxlength="14" autocomplete="off"
                       placeholder="e.g. 412345678901" required>
                <p class="form-message error" id="utrMessage" hidden></p>
                <button type="submit" class="add-btn">I have paid · Confirm payment</button>
            </form>
            <p class="pay-later">Paying later? You can come back any time from <strong>My Orders → Pay now</strong>.</p>
        </div>`;

    panel.addEventListener('click', (event) => { if (event.target === panel) closePayPanel(); });
    document.body.appendChild(panel);
    document.body.classList.add('no-scroll');

    const input = panel.querySelector('#utrInput');
    input.addEventListener('input', () => { input.value = input.value.replace(/[^\d ]/g, ''); });
    panel.querySelector('#utrForm').addEventListener('submit', (event) => submitUpiReference(event, order.id));
    panel.querySelector('.pay-close').focus();
}

function closePayPanel() {
    const panel = document.getElementById('payPanel');
    if (panel) panel.remove();
    document.body.classList.remove('no-scroll');
}

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closePayPanel();
});

async function copyUpiId(button) {
    try {
        await navigator.clipboard.writeText(UPI_SETTINGS.upiId);
        button.textContent = 'Copied ✓';
    } catch (error) {
        button.textContent = 'Select & copy';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 2000);
}

async function submitUpiReference(event, orderId) {
    event.preventDefault();
    const form = event.target;
    const message = form.querySelector('#utrMessage');
    const upiRef = form.querySelector('#utrInput').value.replace(/\s+/g, '');

    if (!/^\d{12}$/.test(upiRef)) {
        message.textContent = 'Please enter the 12-digit UPI transaction ID shown in your payment app.';
        message.hidden = false;
        return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = 'Sending...';

    try {
        const result = await apiRequest(`/api/orders/${orderId}/payment`, { method: 'PUT', body: { upi_ref: upiRef } });
        closePayPanel();
        showToast(result.message);

        const banner = document.getElementById('orderSuccess');
        if (banner && !banner.hidden) {
            const order = myOrders.find(o => o.id === orderId);
            const firstLine = banner.querySelector('p');
            if (firstLine && order) {
                firstLine.innerHTML = `Order <strong>#${order.id}</strong> · Payment of <strong>${formatPrice(order.total_amount)}</strong> sent for confirmation`;
            }
            const nextSteps = banner.querySelector('.next-steps');
            if (nextSteps) nextSteps.textContent = "Payment details received. We'll confirm your payment and start preparing your order.";
            const payButton = banner.querySelector('.pay-now-btn');
            if (payButton) payButton.remove();
        }
        loadMyOrders();
    } catch (error) {
        message.textContent = error.message;
        message.hidden = false;
        button.disabled = false;
        button.textContent = 'I have paid · Confirm payment';
    }
}


/* ---------- Mobile menu (phones) ---------- */

// Adds a "☰ Menu" button to the header. On small screens the links
// stay hidden until it is tapped. (Hidden on tablets and desktops by CSS.)
function setupMobileMenu() {
    const header = document.querySelector('.header');
    const nav = header && header.querySelector('nav');
    if (!header || !nav || header.querySelector('.menu-toggle')) return;

    nav.id = nav.id || 'mainNav';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu-toggle';
    button.setAttribute('aria-controls', nav.id);
    button.setAttribute('aria-expanded', 'false');
    button.innerHTML = '<span aria-hidden="true">☰</span> Menu';

    button.addEventListener('click', () => {
        const open = header.classList.toggle('menu-open');
        button.setAttribute('aria-expanded', String(open));
        button.innerHTML = open ? '<span aria-hidden="true">✕</span> Close' : '<span aria-hidden="true">☰</span> Menu';
    });

    // Close after choosing a link (e.g. #products on the same page)
    nav.addEventListener('click', (event) => {
        if (event.target.tagName === 'A' && header.classList.contains('menu-open')) button.click();
    });

    header.querySelector('.logo').after(button);

    // Account links (filled by renderAuthArea) - shown in this menu on phones
    const navAuth = document.createElement('div');
    navAuth.id = 'navAuth';
    navAuth.className = 'nav-auth';
    nav.appendChild(navAuth);
}


/* ---------- Start ---------- */

// Fixes carts saved by older versions of the site (bad or too-large quantities)
function tidySavedCart() {
    const before = JSON.stringify(cart);
    cart = cart
        .filter(item => item && Number.isInteger(Number(item.id)))
        .map(item => ({
            ...item,
            id: Number(item.id),
            quantity: Math.min(Math.max(1, Math.floor(Number(item.quantity) || 1)), MAX_QTY_PER_ITEM)
        }));
    if (JSON.stringify(cart) !== before) saveCart();
}

document.addEventListener('DOMContentLoaded', async () => {
    setupMobileMenu();
    await loadConfig();      // shop rules from the server (also warns if the server is old/stopped)
    showShopRules();
    tidySavedCart();
    updateCart();
    renderAuthArea();
    refreshLogin();
    setupAuthForms();
    setupSearch();
    setupSort();

    if (document.getElementById('productGrid')) {
        // Support links like index.html?category=Sports
        const categoryFromUrl = new URLSearchParams(location.search).get('category');
        if (categoryFromUrl) currentCategory = categoryFromUrl;

        loadCategories();
        loadProducts();
        loadHomeExtras();
    }

    setupRevealAnimations();

    loadProductDetails();
    setupCartPage();
    setupCheckoutPage();
    setupOrdersPage();
});

// Keep the cart count in sync if the cart changes in another tab
window.addEventListener('storage', (event) => {
    if (event.key === CART_KEY) {
        cart = loadSavedCart(event.newValue);
        updateCart();
        refreshBuyControls();
    }
});
