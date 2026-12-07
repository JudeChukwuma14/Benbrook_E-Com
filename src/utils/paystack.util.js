const ENV = require("../config/env");
const crypto = require("crypto");
const initializePayment = async (
  email,
  amount,
  reference,
  metadata = {},
  callback_url = null
) => {
  try {
    const payload = {
      email: email,
      amount: amount * 100, // converting naira to kobo
      reference: reference,
      metadata: metadata,
    };
    
    if (callback_url) {
      payload.callback_url = callback_url;
    }

    const response = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ENV.PAYSTACK_SECRET_KEY}`,
        },
        body: JSON.stringify(payload),
      },
    );

    const data = await response.json();
    if (!response.ok) {
      throw new Error(
        data.message || data.status || "Failed to initialize payment",
      );
    }
    return data.data;
  } catch (error) {
    console.error("Error in paystack.util.js: ", error.message);
    throw error;
  }
};

//verify paystack webhook signature

const verifySignature = async (req) => {
  const hash = crypto
    .createHmac("sha512", ENV.PAYSTACK_SECRET_KEY)
    .update(req.rawBody || "")
    .digest("hex");

  return hash === req.headers["x-paystack-signature"];
};

const verifyPayment = async (reference) => {
  try {
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${reference}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${ENV.PAYSTACK_SECRET_KEY}`,
        },
      },
    );
    const data = await response.json();
    if (!response.ok) {
      throw new Error(
        data.message || data.status || "Failed to verify payment",
      );
    }
    return data.data;
  } catch (error) {
    console.error("Error in paystack.util.js: ", error.message);
    throw error;
  }
};

module.exports = {
  initializePayment,
  verifySignature,
  verifyPayment,
};
