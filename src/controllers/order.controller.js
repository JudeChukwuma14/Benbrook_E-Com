const Cart = require("../models/cart.model");
const Order = require("../models/order.model");
const User = require("../models/auth.model");
const crypto = require("crypto");
const {
  initializePayment,
  verifyPayment,
  verifySignature,
} = require("../utils/paystack.util");

const resolveCart = async (req) => {
  const userId = req.user?._id ?? null;
  const sessionId = req.headers["x-session-id"] ?? null;

  if (!userId && !sessionId) return null;

  const filter = userId ? { userId } : { sessionId };
  const cart = await Cart.findOne(filter);

  return { cart, userId, sessionId };
};

const checkout = async (req, res) => {
  try {
    const { email: guestEmail, shippingAddress, callback_url } = req.body;
    const resolved = await resolveCart(req);

    if (!resolved) {
      return res.status(403).json({
        message: "Provide an x-session-id header for guest cart or login",
        success: false,
      });
    }

    const { cart, userId, sessionId } = resolved;

    if (!cart || cart.items.length === 0) {
      return res.status(400).json({
        message: "Cart is empty",
        success: false,
      });
    }

    const customerEmail = guestEmail;
    if (userId) {
      const user = await User.findById(userId);
      if (user) customerEmail = user.email;
    }

    if (!customerEmail) {
      return res.status(403).json({
        message: "Customer email is required",
        success: false,
      });
    }

    //generate reference
    const reference = `ORDER-${crypto.randomBytes(8).toString("hex")}-${Date.now()}`;

    // create pending order
    const order = new Order({
      ...(userId ? { userId } : { sessionId }),
      items: cart.items,
      totalAmount: cart.totalAmount,
      paymentReference: reference,
      shippingAddress: shippingAddress || {},
    });

    await order.save();

    // initialize paystack payment
    const metadata = {
      orderId: order._id.toString(),
      ...(userId ? { userId: userId.toString() } : { sessionId: sessionId }),
    };

    const paystackResponse = await initializePayment(
      customerEmail,
      cart.totalAmount,
      reference,
      metadata,
      callback_url
    );

    return res.status(200).json({
      message: "Checkout initialized successfully",
      success: true,
      authorization_url: paystackResponse.authorization_url,
      reference,
      orderId: order._id,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res.status(500).json({
      message: "Internal server error" + error.message,
      success: false,
    });
  }
};

const paystackWebhook = async (req, res) => {
  try {
    if (!verifySignature(req)) {
      return res.status(401).json({
        message: "Invalid webhook signature",
        success: false,
      });
    }

    const event = req.body;

    // Handle the charge.success event from Paystack
    if (event.event == "charge.success") {
      const reference = event.data.reference;

      const order = await Order.findOne({ paymentReference: reference });
      if (!order) {
        return res.status(404).json({
          success: false,
          message: "Order not found",
          order,
        });
      }

      // if order is already paid , ignore
      if (order.status === "paid") {
        return res.status(200).send("OK");
      }

      // update order status
      order.status = "paid";
      order.paystackResponse = event.data;
      await order.save();

      // remove items from cart (optional)

      const filter = order.userId
        ? { userId: order.userId }
        : { sessionId: order.sessionId };
      const cart = await Cart.findOne(filter);

      if (cart) {
        cart.clearCart();
        await cart.save();
      }
    }
    return res.status(200).send("OK");
  } catch (error) {
    console.log("Webhook error" + error.message);
    return res.status(500).json({
      message: "Webhook error" + error.message,
      success: false,
    });
  }
};

const getOrders = async (req, res) => {
  try {
    const userId = req.user?._id ?? null;
    const sessionId = req.headers["x-session-id"] ?? null;

    if (!userId && !sessionId) {
      return res.status(403).json({
        message: "Provide an x-session-id header for guest cart or login",
        success: false,
      });
    }

    const filter = userId ? { userId } : { sessionId };
    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .populate("userId", "userName email");

    return res.status(200).json({
      message: "Orders fetched successfully",
      success: true,
      orders,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res.status(500).json({
      message: "Internal server error" + error.message,
      success: false,
    });
  }
};

const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user?._id ?? null;
    const sessionId = req.headers["x-session-id"] ?? null;

    if (!userId && !sessionId) {
      return res.status(403).json({
        message: "Provide an x-session-id header for guest cart or login",
        success: false,
      });
    }

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    const isOwner =
      (userId && order.userId?.toString() === userId.toString()) ||
      (sessionId && order.sessionId === sessionId);

    if (!isOwner) {
      return res.status(403).json({
        message: "You are not authorized to view this order",
        success: false,
      });
    }

    return res.status(200).json({
      message: "Order fetched successfully",
      success: true,
      order,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res.status(500).json({
      message: "Internal server error" + error.message,
      success: false,
    });
  }
};

const verifyOrderPayment = async (req, res) => {
  try {
    const { reference } = req.params;
    const order = await Order.findOne({ paymentReference: reference });

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
        success: false,
      });
    }

    if (order.status === "paid") {
      return res.status(200).json({
        message: "Order already paid",
        success: false,
      });
    }

    const paystackResponse = await verifyPayment(reference);

    if (paystackResponse.status === "success") {
      order.status = "paid";
      order.paystackResponse = paystackResponse.data;
      await order.save();

      const filter = order.userId
        ? { userId: order.userId }
        : { sessionId: order.sessionId };
      const cart = await Cart.findOne(filter);

      if (cart) {
        cart.clearCart();
        await cart.save();
      }

      return res.status(200).json({
        message: "Payment verified successfully",
        success: true,
        order,
      });
    } else {
      return res.status(400).json({
        message: "Payment verification failed",
        success: false,
      });
    }
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res.status(500).json({
      message: "Internal server error" + error.message,
      success: false,
    });
  }
};


const getAllOrders = async(req,res)=>{
  try {
    if(!req.user || req.user.role !== "admin"){
      return res.status(401).json({
        message:"Unauthorized",
        success:false
      })
    }

    const orders = await Order.find()
    .sort({createdAt: -1})
    .populate("userId","userName email")
    .populate("sessionId","sessionId")

    return res.status(200).json({
      message:"Orders fetched successfully",
      success:true,
      orders
    })
    
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res.status(500).json({
      message: "Internal server error" + error.message,
      success: false,
    });
  }
}


const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!req.user || req.user.role !== "admin") {
       return res.status(403).json({ message: "Admin access required", success: false });
    }

    const validStatuses = ["pending", "paid", "failed", "delivered", "cancelled"];
    if (!validStatuses.includes(status)) {
       return res.status(400).json({ message: "Invalid status", success: false });
    }

    const order = await Order.findByIdAndUpdate(id, { status }, { new: true });
    if (!order) {
       return res.status(404).json({ message: "Order not found", success: false });
    }

    return res.status(200).json({
      success: true,
      message: "Order status updated successfully",
      order,
    });
  } catch (error) {
    console.error("Update Order Status Error:", error);
    return res.status(500).json({ message: "Internal server error: " + error.message });
  }
};

const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user?._id ?? null;
    const sessionId = req.headers["x-session-id"] ?? null;

    if (!userId && !sessionId) {
      return res.status(403).json({ message: "Provide an x-session-id header or login", success: false });
    }

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({ message: "Order not found", success: false });
    }

    const isOwner = (userId && order.userId?.toString() === userId.toString()) || 
                    (sessionId && order.sessionId === sessionId);

    if (!isOwner) {
       return res.status(403).json({ message: "Access denied", success: false });
    }

    if (order.status !== "pending") {
       return res.status(400).json({ message: "Only pending orders can be cancelled", success: false });
    }

    order.status = "cancelled";
    await order.save();

    return res.status(200).json({
      success: true,
      message: "Order cancelled successfully",
      order,
    });
  } catch (error) {
    console.error("Cancel Order Error:", error);
    return res.status(500).json({ message: "Internal server error: " + error.message });
  }
};

module.exports = {
  checkout,
  paystackWebhook,
  getOrderById,
  getOrders,
  verifyOrderPayment,
  getAllOrders,
  updateOrderStatus,
  cancelOrder
};
