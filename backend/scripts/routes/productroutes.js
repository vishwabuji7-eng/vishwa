const express = require('express');
const router = express.Router();

const productController = require('../controllers/productcontroller');
const { uploadProductImage } = require('../middleware/upload');
const { protect, adminOnly } = require('../middleware/auth');

// Viewing products is public. Add / update / delete need an admin login.
// (protect + adminOnly run before the upload, so no file is saved for non-admins)

// Get all categories
router.get('/categories', productController.getCategories);

// Get all products (optional ?category=...&search=...)
router.get('/products', productController.getProducts);

// Get one product
router.get('/products/:id', productController.getProductById);

// Add a new product (JSON, or form-data with an "image" file)
router.post('/products', protect, adminOnly, uploadProductImage, productController.addProduct);

// Update a product
router.put('/products/:id', protect, adminOnly, uploadProductImage, productController.updateProduct);

// Delete a product
router.delete('/products/:id', protect, adminOnly, productController.deleteProduct);

module.exports = router;
