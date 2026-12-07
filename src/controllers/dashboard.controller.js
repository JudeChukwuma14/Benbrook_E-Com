const Order = require("../models/order.model");
const User = require("../models/auth.model");
const Product = require("../models/product.model");

const getAdminDashboardStats = async (req, res) => {
  try {
    // Optional: Basic Admin check if req.user is available
    if (req.user && req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required", success: false });
    }

    // Get total counts
    const totalUsers = await User.countDocuments();
    const totalProducts = await Product.countDocuments();
    const totalOrders = await Order.countDocuments();

    // Calculate total revenue (only from paid or delivered orders)
    const revenueResult = await Order.aggregate([
      { $match: { status: { $in: ["paid", "delivered"] } } },
      { $group: { _id: null, totalRevenue: { $sum: "$totalAmount" } } },
    ]);

    const totalRevenue = revenueResult.length > 0 ? revenueResult[0].totalRevenue : 0;

    // Get order status breakdown
    const orderStatusBreakdown = await Order.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);

    // Format breakdown into a nice object
    const statusCounts = {
      pending: 0,
      paid: 0,
      delivered: 0,
      failed: 0,
      cancelled: 0,
    };
    
    orderStatusBreakdown.forEach((item) => {
      if (item._id) {
        statusCounts[item._id] = item.count;
      }
    });

    // Get recent 5 orders
    const recentOrders = await Order.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .populate("userId", "userName email");

    return res.status(200).json({
      success: true,
      message: "Dashboard statistics fetched successfully",
      data: {
        totalUsers,
        totalProducts,
        totalOrders,
        totalRevenue,
        orderStatusBreakdown: statusCounts,
        recentOrders,
      },
    });
  } catch (error) {
    console.error("Dashboard Stats Error:", error);
    return res.status(500).json({ message: "Internal server error: " + error.message, success: false });
  }
};

module.exports = {
  getAdminDashboardStats,
};
