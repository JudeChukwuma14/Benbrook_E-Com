const mongoose = require("mongoose");

const cartItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    image: {
      type: String,
      default: "",
    },
  },
  { timestamps: true },
);

const cartSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    sessionId: {
      type: String,
      default: null,
    },
    items: {
      type: [cartItemSchema],
      default: [],
    },
    totalAmount: {
      type: Number,
      default: 0,
    },

    itemCount: {
      type: Number,
      default: 0,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

// Logged in user
cartSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $exists: true } },
  },
);

// Guest user
cartSchema.index(
  { sessionId: 1 },
  {
    unique: true,
    partialFilterExpression: { sessionId: { $exists: true } },
  },
);

// Remove expired guest cart automatically
cartSchema.index(
  { expiryDate: 1 },
  {
    expireAfterSeconds: 0,
  },
);

// Calculating the total amount and item count before saving the cart
cartSchema.pre("save", function () {
  if (this.items.length > 0) {
    this.totalAmount = this.items.reduce(
      (total, item) => total + item.price * item.quantity,
      0,
    );

    this.itemCount = this.items.reduce(
      (total, item) => total + item.quantity,
      0,
    );
  } else {
    this.totalAmount = 0;
    this.itemCount = 0;
  }
  
});

// Checking whether the product exists in the cart
cartSchema.methods.hasProduct = function (productId) {
  return this.items.some(
    (item) => item.productId.toString() === productId.toString(),
  );
};

// Return the matchin cart item
cartSchema.methods.getItemByProductId = function (productId) {
  return this.items.find(
    (item) => item.productId.toString() === productId.toString(),
  );
};


// Remove a product from cart
cartSchema.methods.removeProduct = function(productId){
  this.items = this.items.filter(
    (item) => item.productId.toString() !== productId.toString()
  )
}


cartSchema.methods.clearCart = function(){
  this.items = []
  this.totalAmount = 0
  this.itemCount = 0
}

module.exports = mongoose.model("Cart", cartSchema)