const express = require("express");
const {
  checkout,
  paystackWebhook,
  verifyOrderPayment,
  getAllOrders,
  getOrders,
  getOrderById,
  updateOrderStatus,
  cancelOrder,
} = require("../controllers/order.controller");
const { verifyToken } = require("../middlewares/tokenValidation");

const router = express.Router();

router.post("/checkout", checkout);
router.post("/webhook", paystackWebhook);
router.get("/verify/:reference", verifyOrderPayment);

// Admin routes (should ideally be protected with middleware in the future)
router.get("/admin/all", verifyToken, getAllOrders);
router.patch("/admin/:id/status",verifyToken, updateOrderStatus);

// User routes
router.get("/", getOrders);
router.get("/:id", getOrderById);
router.post("/:id/cancel", cancelOrder);

module.exports = router;
