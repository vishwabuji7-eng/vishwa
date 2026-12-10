const db = require('../config/db');
const { deleteUploadedImage } = require('../middleware/upload');

// -----------------------------------------------------
// Helpers
// -----------------------------------------------------

// Image path to store: an uploaded file wins over a typed URL
const getImageFromRequest = (req, body) => {
    if (req.file) return '/uploads/products/' + req.file.filename;
    return body.image !== undefined ? String(body.image).trim() : undefined;
};

// Checks product fields. Returns an error message, or null if valid.
// For updates (isUpdate = true) only the fields that were sent are checked.
const validateProduct = (data, isUpdate = false) => {
    if (!isUpdate || data.name !== undefined) {
        if (!data.name || !String(data.name).trim()) {
            return 'Product name is required';
        }
    }

    if (!isUpdate || data.price !== undefined) {
        const price = Number(data.price);
        if (data.price === undefined || data.price === '' || isNaN(price) || price < 0) {
            return 'Price must be a valid number (0 or more)';
        }
    }

    if (data.old_price !== undefined && data.old_price !== '' && data.old_price !== null) {
        const oldPrice = Number(data.old_price);
        if (isNaN(oldPrice) || oldPrice < 0) {
            return 'Old price must be a valid number (0 or more)';
        }
    }

    if (data.stock !== undefined && data.stock !== '') {
        const stock = Number(data.stock);
        if (!Number.isInteger(stock) || stock < 0) {
            return 'Stock must be a whole number (0 or more)';
        }
    }

    return null;
};

// Empty old_price means "no discount"
const toOldPrice = (value) =>
    value === undefined || value === '' || value === null ? null : Number(value);


// -----------------------------------------------------
// GET /api/products
// Optional filters: ?category=Sports  ?search=shirt
// -----------------------------------------------------
exports.getProducts = async (req, res) => {
    try {
        const { category, search } = req.query;

        let sql = 'SELECT * FROM products WHERE 1=1';
        const params = [];

        if (category && category !== 'All') {
            sql += ' AND category = ?';
            params.push(category);
        }

        if (search) {
            sql += ' AND (name LIKE ? OR description LIKE ? OR category LIKE ?)';
            const term = `%${search}%`;
            params.push(term, term, term);
        }

        sql += ' ORDER BY id DESC';

        const [products] = await db.query(sql, params);

        res.status(200).json(products);
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Failed to fetch products'
        });
    }
};


// -----------------------------------------------------
// GET /api/products/:id
// -----------------------------------------------------
exports.getProductById = async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM products WHERE id = ?',
            [req.params.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: 'Product not found' });
        }

        res.status(200).json(rows[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch product' });
    }
};


// -----------------------------------------------------
// GET /api/categories  -> ["Beauty", "Electronics", ...]
// -----------------------------------------------------
exports.getCategories = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT DISTINCT category FROM products
             WHERE category IS NOT NULL AND category <> ''
             ORDER BY category`
        );

        res.status(200).json(rows.map(row => row.category));
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch categories' });
    }
};


// -----------------------------------------------------
// POST /api/products
// Accepts JSON, or multipart/form-data with an "image" file.
// -----------------------------------------------------
exports.addProduct = async (req, res) => {
    const body = req.body || {};

    try {
        const { name, description, price, old_price, category, stock } = body;

        const error = validateProduct(body);
        if (error) {
            if (req.file) deleteUploadedImage('/uploads/products/' + req.file.filename);
            return res.status(400).json({ message: error });
        }

        const image = getImageFromRequest(req, body);

        const [result] = await db.query(
            `INSERT INTO products
            (name, description, price, old_price, category, image, stock)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                String(name).trim(),
                description || '',
                Number(price),
                toOldPrice(old_price),
                category || '',
                image || '',
                Number(stock) || 0
            ]
        );

        res.status(201).json({
            message: 'Product added successfully',
            productId: result.insertId
        });
    } catch (error) {
        console.error(error);
        if (req.file) deleteUploadedImage('/uploads/products/' + req.file.filename);
        res.status(500).json({
            message: 'Failed to add product'
        });
    }
};


// -----------------------------------------------------
// PUT /api/products/:id
// Send only the fields you want to change (JSON or form-data).
// A new "image" file replaces the old uploaded image.
// -----------------------------------------------------
exports.updateProduct = async (req, res) => {
    const body = req.body || {};

    try {
        const [rows] = await db.query(
            'SELECT * FROM products WHERE id = ?',
            [req.params.id]
        );

        if (rows.length === 0) {
            if (req.file) deleteUploadedImage('/uploads/products/' + req.file.filename);
            return res.status(404).json({ message: 'Product not found' });
        }

        const error = validateProduct(body, true);
        if (error) {
            if (req.file) deleteUploadedImage('/uploads/products/' + req.file.filename);
            return res.status(400).json({ message: error });
        }

        const existing = rows[0];
        const newImage = getImageFromRequest(req, body);

        const updated = {
            name:        body.name !== undefined ? String(body.name).trim() : existing.name,
            description: body.description !== undefined ? body.description : existing.description,
            price:       body.price !== undefined ? Number(body.price) : existing.price,
            old_price:   body.old_price !== undefined ? toOldPrice(body.old_price) : existing.old_price,
            category:    body.category !== undefined ? body.category : existing.category,
            image:       newImage !== undefined ? newImage : existing.image,
            stock:       body.stock !== undefined && body.stock !== '' ? Number(body.stock) : existing.stock
        };

        await db.query(
            `UPDATE products
             SET name = ?, description = ?, price = ?, old_price = ?,
                 category = ?, image = ?, stock = ?
             WHERE id = ?`,
            [
                updated.name, updated.description, updated.price, updated.old_price,
                updated.category, updated.image, updated.stock,
                req.params.id
            ]
        );

        // Remove the old uploaded file if the image was replaced
        if (updated.image !== existing.image) {
            deleteUploadedImage(existing.image);
        }

        res.status(200).json({
            message: 'Product updated successfully',
            product: { id: Number(req.params.id), ...updated }
        });
    } catch (error) {
        console.error(error);
        if (req.file) deleteUploadedImage('/uploads/products/' + req.file.filename);
        res.status(500).json({ message: 'Failed to update product' });
    }
};


// -----------------------------------------------------
// DELETE /api/products/:id
// Past orders keep their copy of the product name and price.
// -----------------------------------------------------
exports.deleteProduct = async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT image FROM products WHERE id = ?',
            [req.params.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: 'Product not found' });
        }

        await db.query('DELETE FROM products WHERE id = ?', [req.params.id]);

        deleteUploadedImage(rows[0].image);

        res.status(200).json({ message: 'Product deleted successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to delete product' });
    }
};
