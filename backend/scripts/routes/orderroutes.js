const express = require('express');
const router = express.Router();

const orderController = require('../controllers/ordercontroller');
const { protect, adminOnly } = require('../middleware/auth');

// All order routes need a logged-in user

// Place an order from the cart
router.post('/orders', protect, orderController.placeOrder);

// The logged-in user's orders (must stay above /orders/:id)
router.get('/orders/my', protect, orderController.getMyOrders);

// One order (owner or admin)
router.get('/orders/:id', protect, orderController.getOrderById);

// Cancel a Pending order
router.put('/orders/:id/cancel', protect, orderController.cancelOrder);

// Send the UPI transaction ID after paying with GPay / any UPI app
router.put('/orders/:id/payment', protect, orderController.submitUpiPayment);

// ----- Admin only -----

// Dashboard numbers
router.get('/admin/stats', protect, adminOnly, orderController.getDashboardStats);

// All orders (optional ?status=Pending)
router.get('/admin/orders', protect, adminOnly, orderController.getAllOrders);

// Change an order's status
router.put('/admin/orders/:id/status', protect, adminOnly, orderController.updateOrderStatus);

// Change an order's payment status (e.g. confirm a UPI payment)
router.put('/admin/orders/:id/payment', protect, adminOnly, orderController.updatePaymentStatus);

module.exports = router;
