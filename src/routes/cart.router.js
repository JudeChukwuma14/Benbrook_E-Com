const express = require("express");
const {
  getCart,
  addToCart,
  increaseQuantity,
  decreaseQuantity,
  removeFromCart,
  clearCart,
} = require("../controllers/cart.controller");
const router = express.Router();

router.get("/all_cart", getCart);
router.post("/add", addToCart);
router.patch("/increase/:productId", increaseQuantity);
router.patch("/decrease/:productId", decreaseQuantity);
router.delete("/remove/:productId", removeFromCart);
router.delete("/clear", clearCart);

module.exports = router;
