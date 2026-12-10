const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Uploaded product images are saved in backend/uploads/products
// and served by server.js at http://localhost:5000/uploads/products/<file>
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'products');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_SIZE_MB = 3;

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
        // e.g. product-1765263000000-123456789.jpg  (unique, no spaces)
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `product-${unique}${ext}`);
    }
});

const multerUpload = multer({
    storage,
    limits: { fileSize: MAX_SIZE_MB * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (ALLOWED_TYPES.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only JPG, PNG, WEBP or GIF images are allowed'));
        }
    }
});

// Accepts one optional file in the form field named "image".
// Turns upload errors into a clean 400 JSON response.
const uploadProductImage = (req, res, next) => {
    multerUpload.single('image')(req, res, (error) => {
        if (!error) return next();

        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ message: `Image must be smaller than ${MAX_SIZE_MB} MB` });
        }
        return res.status(400).json({ message: error.message });
    });
};

// Deletes an image file only if it was uploaded to our server
// (external URLs such as https://... are left alone).
const deleteUploadedImage = (imagePath) => {
    if (!imagePath || !imagePath.startsWith('/uploads/products/')) return;

    const fileName = path.basename(imagePath);
    fs.unlink(path.join(UPLOAD_DIR, fileName), () => {
        // ignore errors: the file may already be gone
    });
};

module.exports = { uploadProductImage, deleteUploadedImage };
