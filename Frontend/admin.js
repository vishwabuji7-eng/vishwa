/* =================================
   VISWA - ADMIN PANEL
   Loaded only by admin.html, after script.js
   (uses its helpers: apiRequest, apiGet, escapeHTML,
    formatPrice, imageUrl, showToast, showFormMessage...)
================================= */

let adminProducts = [];
let editingProductId = null;     // null = adding a new product
let editingOriginalImage = '';

const ORDER_STATUSES = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];


/* ---------- Access check + tabs ---------- */

document.addEventListener('DOMContentLoaded', async () => {
    if (!isLoggedIn()) {
        location.replace('login.html?redirect=admin.html');
        return;
    }

    // Confirm the role with the server (the saved copy could be old)
    try {
        const user = await apiRequest('/api/auth/me');
        if (user.role !== 'admin') return showDenied();
    } catch (error) {
        if (!isLoggedIn()) {
            location.replace('login.html?redirect=admin.html');
            return;
        }
        return showDenied();
    }

    document.getElementById('adminPage').hidden = false;
    setupTabs();
    setupProductForm();

    document.getElementById('adminProductSearch').addEventListener('input', renderAdminProducts);
    document.getElementById('orderStatusFilter').addEventListener('change', loadAdminOrders);

    loadDashboard();
    loadAdminProducts();
    loadAdminOrders();
});

function showDenied() {
    document.getElementById('adminDenied').hidden = false;
}

function setupTabs() {
    const buttons = document.querySelectorAll('.admin-tabs button');

    const openTab = (name) => {
        buttons.forEach(b => b.classList.toggle('active', b.dataset.tab === name));
        document.querySelectorAll('.admin-panel').forEach(panel => {
            panel.hidden = panel.id !== 'tab-' + name;
        });
        history.replaceState(null, '', '#' + name);
    };

    buttons.forEach(button => button.addEventListener('click', () => openTab(button.dataset.tab)));

    // admin.html#orders opens the Orders tab directly
    const fromHash = location.hash.slice(1);
    if (['dashboard', 'products', 'orders'].includes(fromHash)) openTab(fromHash);
}


/* ---------- Dashboard ---------- */

async function loadDashboard() {
    const grid = document.getElementById('statGrid');

    try {
        const stats = await apiRequest('/api/admin/stats');

        const cards = [
            { label: 'Total Revenue', value: formatPrice(stats.orders.revenue), note: 'excluding cancelled orders' },
            { label: 'Total Orders', value: stats.orders.total, tab: 'orders',
              note: `${stats.orders.pending} pending` + (stats.orders.toVerify ? ` · ${stats.orders.toVerify} UPI payment${stats.orders.toVerify > 1 ? 's' : ''} to verify` : '') },
            { label: 'Products', value: stats.products.total, note: `${stats.products.outOfStock} out of stock`, tab: 'products' },
            { label: 'Customers', value: stats.customers, note: 'registered accounts' }
        ];

        grid.innerHTML = cards.map(card => `
            <div class="stat-card ${card.tab ? 'clickable' : ''}"
                 ${card.tab ? `onclick="document.querySelector('[data-tab=${card.tab}]').click()"` : ''}>
                <span>${card.label}</span>
                <strong>${escapeHTML(card.value)}</strong>
                <small>${escapeHTML(card.note)}</small>
            </div>`).join('');

        const lowBox = document.getElementById('lowStockBox');
        if (stats.lowStockProducts.length) {
            document.getElementById('lowStockList').innerHTML = stats.lowStockProducts.map(p => `
                <div class="summary-row">
                    <span>${escapeHTML(p.name)}</span>
                    <span class="${p.stock === 0 ? 'out-stock' : 'low-stock'}">${p.stock === 0 ? 'Out of stock' : p.stock + ' left'}</span>
                </div>`).join('');
            lowBox.hidden = false;
        } else {
            lowBox.hidden = true;
        }
    } catch (error) {
        grid.innerHTML = `<p class="products-status error">${escapeHTML(error.message)}</p>`;
    }
}


/* ---------- Products ---------- */

async function loadAdminProducts() {
    try {
        adminProducts = await apiGet('/api/products');
        renderAdminProducts();
        fillCategoryOptions();
    } catch (error) {
        document.getElementById('adminProductRows').innerHTML =
            `<tr><td colspan="6" class="out-stock">${escapeHTML(error.message)}</td></tr>`;
    }
}

function renderAdminProducts() {
    const tbody = document.getElementById('adminProductRows');
    const filter = document.getElementById('adminProductSearch').value.trim().toLowerCase();

    const rows = adminProducts.filter(p =>
        !filter ||
        p.name.toLowerCase().includes(filter) ||
        String(p.category || '').toLowerCase().includes(filter)
    );

    if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6">No products found.</td></tr>`;
        return;
    }

    tbody.innerHTML = rows.map(p => {
        const stock = Number(p.stock) || 0;
        const stockClass = stock === 0 ? 'out-stock' : stock <= 5 ? 'low-stock' : '';
        return `
            <tr>
                <td><img src="${escapeHTML(imageUrl(p.image))}" alt=""
                         onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;"></td>
                <td data-label="Name">
                    <a href="product.html?id=${p.id}" target="_blank">${escapeHTML(p.name)}</a>
                    <small>#${p.id}</small>
                </td>
                <td data-label="Category">${escapeHTML(p.category || '—')}</td>
                <td data-label="Price">
                    ${formatPrice(p.price)}
                    ${Number(p.old_price) > Number(p.price) ? `<small><del>${formatPrice(p.old_price)}</del></small>` : ''}
                </td>
                <td data-label="Stock"><span class="${stockClass}">${stock}</span></td>
                <td class="row-actions">
                    <button type="button" class="secondary-btn" onclick="openProductForm(${p.id})">Edit</button>
                    <button type="button" class="danger-btn" onclick="deleteProduct(${p.id})">Delete</button>
                </td>
            </tr>`;
    }).join('');
}

function fillCategoryOptions() {
    const categories = [...new Set(adminProducts.map(p => p.category).filter(Boolean))].sort();
    document.getElementById('categoryOptions').innerHTML =
        categories.map(c => `<option value="${escapeHTML(c)}">`).join('');
}

async function deleteProduct(id) {
    const product = adminProducts.find(p => p.id === id);
    if (!product) return;

    if (!confirm(`Delete "${product.name}"?\n\nIt will be removed from the store. Past orders keep their copy of it. This cannot be undone.`)) {
        return;
    }

    try {
        const result = await apiRequest(`/api/products/${id}`, { method: 'DELETE' });
        showToast(result.message);
        loadAdminProducts();
        loadDashboard();
    } catch (error) {
        showToast(error.message, 'error');
    }
}


/* ---------- Add / Edit product pop-up ---------- */

function setupProductForm() {
    const form = document.getElementById('productForm');
    const fileInput = document.getElementById('p_image_file');
    const urlInput = document.getElementById('p_image_url');

    fileInput.addEventListener('change', () => {
        const file = fileInput.files[0];
        if (!file) return setPreview(urlInput.value.trim() || editingOriginalImage);
        if (file.size > 3 * 1024 * 1024) {
            showFormMessage('Image must be smaller than 3 MB');
            fileInput.value = '';
            return;
        }
        setPreview(URL.createObjectURL(file), true);
    });

    urlInput.addEventListener('input', () => {
        if (!fileInput.files[0]) setPreview(urlInput.value.trim() || editingOriginalImage);
    });

    form.addEventListener('submit', saveProduct);

    // Close with Esc or by clicking the dark background
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeProductForm(); });
    document.getElementById('productModal').addEventListener('click', (e) => {
        if (e.target.id === 'productModal') closeProductForm();
    });
}

function setPreview(src, isLocalFile = false) {
    const img = document.getElementById('imagePreview');
    img.onerror = () => { img.onerror = null; img.src = PLACEHOLDER_IMAGE; };
    img.src = isLocalFile ? src : imageUrl(src);
}

function openProductForm(id = null) {
    const form = document.getElementById('productForm');
    form.reset();
    document.getElementById('formMessage').hidden = true;

    editingProductId = id;
    const product = id ? adminProducts.find(p => p.id === id) : null;
    editingOriginalImage = product ? product.image || '' : '';

    document.getElementById('productFormTitle').textContent = product ? `Edit Product #${product.id}` : 'Add Product';
    document.getElementById('saveProductBtn').textContent = product ? 'SAVE CHANGES' : 'ADD PRODUCT';

    if (product) {
        form.name.value = product.name;
        form.category.value = product.category || '';
        form.stock.value = product.stock;
        form.price.value = Number(product.price);
        form.old_price.value = product.old_price ? Number(product.old_price) : '';
        form.description.value = product.description || '';
        // Show the URL only for external images (uploaded files show in the preview)
        document.getElementById('p_image_url').value =
            editingOriginalImage.startsWith('http') ? editingOriginalImage : '';
    } else {
        form.stock.value = 10;
    }

    setPreview(editingOriginalImage);
    document.getElementById('productModal').hidden = false;
    document.body.style.overflow = 'hidden';
    form.name.focus();
}

function closeProductForm() {
    document.getElementById('productModal').hidden = true;
    document.body.style.overflow = '';
}

async function saveProduct(event) {
    event.preventDefault();
    const form = event.target;

    const name = form.name.value.trim();
    const price = form.price.value.trim();
    const oldPrice = form.old_price.value.trim();
    const stock = form.stock.value.trim();
    const file = document.getElementById('p_image_file').files[0];
    const imageUrlValue = document.getElementById('p_image_url').value.trim();

    if (!name) return showFormMessage('Please enter the product name');
    if (price === '' || isNaN(price) || Number(price) < 0) return showFormMessage('Please enter a valid selling price');
    if (oldPrice !== '' && (isNaN(oldPrice) || Number(oldPrice) < 0)) return showFormMessage('Please enter a valid original price');
    if (stock === '' || !Number.isInteger(Number(stock)) || Number(stock) < 0) return showFormMessage('Stock must be a whole number (0 or more)');
    if (imageUrlValue && !/^https?:\/\//i.test(imageUrlValue)) return showFormMessage('Image URL must start with http:// or https://');

    const data = new FormData();
    data.append('name', name);
    data.append('category', form.category.value.trim());
    data.append('price', price);
    data.append('old_price', oldPrice);          // empty = no discount
    data.append('stock', stock);
    data.append('description', form.description.value.trim());

    if (file) {
        data.append('image', file);
    } else if (imageUrlValue && imageUrlValue !== editingOriginalImage) {
        data.append('image', imageUrlValue);
    }

    const button = document.getElementById('saveProductBtn');
    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = 'Saving...';

    try {
        const result = editingProductId
            ? await apiRequest(`/api/products/${editingProductId}`, { method: 'PUT', body: data })
            : await apiRequest('/api/products', { method: 'POST', body: data });

        closeProductForm();
        showToast(result.message);
        loadAdminProducts();
        loadDashboard();
    } catch (error) {
        showFormMessage(error.message);
    } finally {
        button.disabled = false;
        button.textContent = originalText;
    }
}


/* ---------- Orders ---------- */

async function loadAdminOrders() {
    const box = document.getElementById('adminOrders');
    const filter = document.getElementById('orderStatusFilter');
    const value = filter.value;
    const query = !value ? ''
        : value.startsWith('payment:') ? '?payment=' + encodeURIComponent(value.slice(8))
        : '?status=' + encodeURIComponent(value);

    try {
        const orders = await apiRequest('/api/admin/orders' + query);

        if (orders.length === 0) {
            box.innerHTML = `
                <div class="empty-state">
                    <h2>No orders${value ? ': ' + escapeHTML(filter.options[filter.selectedIndex].text.toLowerCase()) : ''}</h2>
                    <p>Customer orders will appear here.</p>
                </div>`;
            return;
        }

        box.innerHTML = orders.map(adminOrderHTML).join('');
    } catch (error) {
        box.innerHTML = `<p class="products-status error">${escapeHTML(error.message)}</p>`;
    }
}

function adminOrderHTML(order) {
    const date = new Date(order.created_at).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
    });
    const isFinal = order.status === 'Delivered' || order.status === 'Cancelled';

    return `
        <article class="order-card">
            <div class="order-head">
                <div>
                    <h3>Order #${order.id}</h3>
                    <p>${escapeHTML(date)} · ${escapeHTML(order.customer_email)}</p>
                </div>
                <div class="status-control">
                    <span class="status-badge status-${escapeHTML(order.status.toLowerCase())}">${escapeHTML(order.status)}</span>
                    ${isFinal ? '' : `
                        <select aria-label="Change status of order ${order.id}"
                                onchange="changeOrderStatus(${order.id}, this)">
                            <option value="">Change status…</option>
                            ${ORDER_STATUSES.filter(s => s !== order.status)
                                .map(s => `<option value="${s}">${s}</option>`).join('')}
                        </select>`}
                </div>
            </div>

            <div class="order-items">
                ${order.items.map(item => `
                    <div class="order-item">
                        <img src="${escapeHTML(imageUrl(item.image))}" alt=""
                             onerror="this.onerror=null;this.src=PLACEHOLDER_IMAGE;">
                        <span class="order-item-name">
                            ${escapeHTML(item.product_name)}
                            <small>${formatPrice(item.price)} × ${item.quantity}</small>
                        </span>
                        <strong>${formatPrice(item.price * item.quantity)}</strong>
                    </div>`).join('')}
            </div>

            ${adminPaymentHTML(order)}

            <div class="order-foot">
                <div class="order-address">
                    <strong>Deliver to:</strong> ${escapeHTML(order.customer_name)}, ${escapeHTML(order.phone)}<br>
                    ${escapeHTML(addressText(order))}
                    ${mapLinkHTML(order.latitude, order.longitude, 'Open delivery location in Google Maps')}
                </div>
                <div class="order-total">
                    ${Number(order.shipping_fee) > 0 ? `<small>incl. ${formatPrice(order.shipping_fee)} delivery</small>` : '<small>Free delivery</small>'}
                    <span>Total: <strong>${formatPrice(order.total_amount)}</strong></span>
                    <small>${escapeHTML(order.payment_method)}</small>
                </div>
            </div>
        </article>`;
}

// Payment row: method, status, UPI transaction ID and controls to confirm / change it
function adminPaymentHTML(order) {
    const allStatuses = PAYMENT_STATUS_LIST.length ? PAYMENT_STATUS_LIST
        : ['Pay on delivery', 'Awaiting payment', 'Verifying', 'Paid', 'Failed', 'Refund due', 'Refunded', 'Not required'];
    const statuses = allStatuses.filter(s => s !== order.payment_status);
    const verifying = order.payment_status === 'Verifying';
    const paidAt = order.paid_at
        ? new Date(order.paid_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
        : '';

    return `
        <div class="order-payment ${verifying ? 'needs-action' : ''}">
            <div>
                <span class="summary-label">Payment</span>
                <strong>${escapeHTML(order.payment_method)}</strong>
                ${paymentBadgeHTML(order.payment_status)}
                ${order.upi_ref ? `<small class="utr">UPI transaction ID (UTR): <strong>${escapeHTML(order.upi_ref)}</strong></small>` : ''}
                ${paidAt ? `<small class="utr">Paid on ${escapeHTML(paidAt)}</small>` : ''}
                ${verifying ? `<small class="pay-note">Check that ${formatPrice(order.total_amount)} with this UTR arrived in your UPI / bank app, then confirm.</small>` : ''}
            </div>
            <div class="payment-controls">
                ${verifying ? `
                    <button type="button" class="add-btn small-btn" onclick="changePaymentStatus(${order.id}, 'Paid')">✓ Payment received</button>
                    <button type="button" class="remove-btn" onclick="changePaymentStatus(${order.id}, 'Failed')">Not received</button>` : ''}
                <select aria-label="Change payment status of order ${order.id}"
                        onchange="changePaymentStatus(${order.id}, this.value, this)">
                    <option value="">Payment status…</option>
                    ${statuses.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('')}
                </select>
            </div>
        </div>`;
}

async function changePaymentStatus(orderId, paymentStatus, select = null) {
    if (!paymentStatus) return;

    const warnings = {
        Paid: `Confirm that the payment for order #${orderId} has arrived in your account?`,
        Failed: `Mark the payment for order #${orderId} as NOT received? The customer will be asked to check the transaction ID.`,
        Refunded: `Mark order #${orderId} as refunded? Only do this after sending the money back.`
    };
    if (warnings[paymentStatus] && !confirm(warnings[paymentStatus])) {
        if (select) select.value = '';
        return;
    }

    try {
        const result = await apiRequest(`/api/admin/orders/${orderId}/payment`, {
            method: 'PUT',
            body: { payment_status: paymentStatus }
        });
        showToast(result.message);
        loadAdminOrders();
        loadDashboard();
    } catch (error) {
        showToast(error.message, 'error');
        if (select) select.value = '';
    }
}

async function changeOrderStatus(orderId, select) {
    const status = select.value;
    if (!status) return;

    const warning = status === 'Cancelled'
        ? `Cancel order #${orderId}? The items go back into stock. This cannot be undone.`
        : status === 'Delivered'
            ? `Mark order #${orderId} as Delivered? It cannot be changed after this.`
            : null;

    if (warning && !confirm(warning)) {
        select.value = '';
        return;
    }

    try {
        const result = await apiRequest(`/api/admin/orders/${orderId}/status`, {
            method: 'PUT',
            body: { status }
        });
        showToast(result.message + (result.paymentStatus === 'Refund due' ? ' · UPI payment needs a refund' : ''));
        loadAdminOrders();
        loadDashboard();
        if (status === 'Cancelled') loadAdminProducts();   // stock changed
    } catch (error) {
        showToast(error.message, 'error');
        select.value = '';
    }
}
