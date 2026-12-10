const express = require('express');
const router = express.Router();

const authController = require('../controllers/authcontroller');
const { protect } = require('../middleware/auth');

// Create a customer account
router.post('/auth/register', authController.register);

// Log in (customer or admin)
router.post('/auth/login', authController.login);

// Get the logged-in user
router.get('/auth/me', protect, authController.getMe);

module.exports = router;
