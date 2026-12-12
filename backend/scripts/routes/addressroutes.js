const express = require('express');
const router = express.Router();

const addressController = require('../controllers/addresscontroller');
const { protect } = require('../middleware/auth');

// Saved delivery addresses of the logged-in customer

router.get('/addresses', protect, addressController.getMyAddresses);
router.post('/addresses', protect, addressController.createAddress);
router.put('/addresses/:id', protect, addressController.updateAddress);
router.delete('/addresses/:id', protect, addressController.deleteAddress);

module.exports = router;
