const express = require("express");
const {
  getAdminDashboardStats,
} = require("../controllers/dashboard.controller");
const { verifyToken } = require("../middlewares/tokenValidation");
const router = express.Router();

router.get("/admin/stats", verifyToken, getAdminDashboardStats);

module.exports = router;
