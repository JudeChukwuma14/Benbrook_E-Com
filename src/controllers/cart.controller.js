const Cart = require("../models/cart.model");
const Product = require("../models/product.model");

// Create Helper function  to Priority: logged in user > guest user

const resolveCart = async (req) => {
  const userId = req.user?._id ?? null;
  const sessionId = req.headers["x-session-id"] ?? null;

  if (!userId && !sessionId) return null;

  const filter = userId ? { userId } : { sessionId };
  const cart = await Cart.findOne(filter);

  return { cart, userId, sessionId };
};

const addToCart = async (req, res) => {
  try {
    const { productId, quantity = 1 } = req.body;

    if (!productId) {
      return res
        .status(400)
        .json({ message: "Product ID is required", success: false });
    }

    if (quantity < 1) {
      return res
        .status(400)
        .json({ message: "Quantity must be at least 1", success: false });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res
        .status(404)
        .json({ message: "Product not found", success: false });
    }

    const resolved = await resolveCart(req);

    if (!resolved) {
      return res.status(403).json({
        message: "Provide an x-session-id header for  guest cart",
        success: false,
      });
    }

    let { cart, userId, sessionId } = resolved;

    if (!cart) {
      const expiryDate = userId
        ? null
        : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

      cart = new Cart({
        ...(userId ? { userId } : { sessionId }),
        items: [],
        expiryDate: expiryDate,
      });
    }

    const existingItem = cart.hasProduct(productId)
      ? cart.getItemByProductId(productId)
      : null;
    const newQty = existingItem ? existingItem.quantity + quantity : quantity;

    if (newQty > product.quantity) {
      return res.status(400).json({
        message: `Available stock is only ${product.quantity}. You requested ${newQty}`,
        success: false,
      });
    }

    if (existingItem) {
      existingItem.quantity = newQty;
    } else {
      cart.items.push({
        productId: product._id,
        quantity: quantity,
        price: product.price,
        name: product.productName,
        image: product.images[0] ?? "",
      });
    }
    await cart.save();
    return res.status(200).json({
      success: true,
      message: "Item added to cart successfully",
      cart,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res
      .status(500)
      .json({ message: "Internal server error" + error.message });
  }
};

const increaseQuantity = async (req, res) => {
  try {
    const { productId } = req.params;
    const resolved = await resolveCart(req);

    if (!resolved) {
      return res
        .status(404)
        .json({ message: "Provide valid cart identity", success: false });
    }
    const { cart } = resolved;
    if (!cart) {
      return res
        .status(404)
        .json({ message: "Cart not found", success: false });
    }

    if (!cart.hasProduct(productId)) {
      return res
        .status(404)
        .json({ message: "Product not found in cart", success: false });
    }

    const product = await Product.findById(productId);
    const item = cart.getItemByProductId(productId);

    if (item.quantity >= product.quantity) {
      return res.status(400).json({
        message: `Available stock is only ${product.quantity}. You requested ${item.quantity}`,
        success: false,
      });
    }

    // item.quantity++
    item.quantity += 1;
    await cart.save();
    return res.status(200).json({
      success: true,
      message: "Item quantity increased successfully",
      cart,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res
      .status(500)
      .json({ message: "Internal server error" + error.message });
  }
};

const decreaseQuantity = async (req, res) => {
  try {
    const { productId } = req.params;
    const resolved = await resolveCart(req);

    if (!resolved) {
      return res
        .status(404)
        .json({ message: "Provide valid cart identity", success: false });
    }
    const { cart } = resolved;
    if (!cart) {
      return res
        .status(404)
        .json({ message: "Cart not found", success: false });
    }

    if (!cart.hasProduct(productId)) {
      return res
        .status(404)
        .json({ message: "Product not found in cart", success: false });
    }

    const item = cart.getItemByProductId(productId);
    if (item.quantity <= 1) {
      cart.removeProduct(productId);
      await cart.save();
      return res.status(200).json({
        success: true,
        message: "Item removed from cart successfully",
        cart,
      });
    } else {
      item.quantity -= 1;
      await cart.save();
      return res.status(200).json({
        success: true,
        message: "Item quantity decreased successfully",
        cart,
      });
    }

    await cart.save();
    return res.status(200).json({
      success: true,
      message: "Item quantity decreased successfully",
      cart,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res
      .status(500)
      .json({ message: "Internal server error" + error.message });
  }
};

const removeFromCart = async (req, res) => {
  try {
    const { productId } = req.params;
    const resolved = await resolveCart(req);

    if (!resolved) {
      return res
        .status(404)
        .json({ message: "Provide valid cart identity", success: false });
    }
    const { cart } = resolved;
    if (!cart) {
      return res
        .status(404)
        .json({ message: "Cart not found", success: false });
    }

    if (!cart.hasProduct(productId)) {
      return res
        .status(404)
        .json({ message: "Product not found in cart", success: false });
    }

    cart.removeProduct(productId);
    await cart.save();
    return res.status(200).json({
      success: true,
      message: "Item removed from cart successfully",
      cart,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res
      .status(500)
      .json({ message: "Internal server error" + error.message });
  }
};

const clearCart = async (req, res) => {
  try {
    const resolved = await resolveCart(req);

    if (!resolved) {
      return res
        .status(404)
        .json({ message: "Provide valid cart identity", success: false });
    }
    const { cart } = resolved;
    if (!cart) {
      return res
        .status(404)
        .json({ message: "Cart not found", success: false });
    }

    cart.clearCart();
    await cart.save();
    return res.status(200).json({
      success: true,
      message: "Cart cleared successfully",
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res
      .status(500)
      .json({ message: "Internal server error" + error.message });
  }
};

const getCart = async (req, res) => {
  try {
    const resolved = await resolveCart(req);

    if (!resolved) {
      return res
        .status(404)
        .json({ message: "Provide valid cart identity", success: false });
    }
    const { cart } = resolved;
    if (!cart) {
      return res.status(200).json({
        message: "Cart is empty",
        success: true,
        data: {
          items: [],
          totalAmount: 0,
          itemCount: 0,
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: "Cart fetched successfully",
      cart,
    });
  } catch (error) {
    console.log("Internal server error" + error.message);
    return res
      .status(500)
      .json({ message: "Internal server error" + error.message });
  }
};
module.exports = {
  addToCart,
  increaseQuantity,
  decreaseQuantity,
  removeFromCart,
  getCart,
  clearCart,
};
