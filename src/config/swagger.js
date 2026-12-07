const path = require("path");
const swaggerJSDoc = require("swagger-jsdoc");
const ENV = require("./env");
const {
  securitySchemes,
  parameters,
  schemas,
  responses,
} = require("../docs/components");

const servers = [
  {
    url: `http://localhost:${ENV.PORT || 5000}`,
    description: "Local Development Server",
  },
];

if (process.env.PRODUCTION_URL) {
  servers.push({
    url: process.env.PRODUCTION_URL,
    description: "Configured Production Server",
  });
}

const swaggerDefinition = {
  openapi: "3.0.3",
  info: {
    title: "July Class E-Commerce Backend API",
    version: "1.0.0",
    description: `
Comprehensive, source-verified REST API documentation for the **July Class E-Commerce Backend** built with Express 5, MongoDB/Mongoose, JWT Authentication, Cloudinary, Nodemailer (Gmail OAuth2), and Paystack.

---

### Base Paths
All API routes are mounted under versioned module prefixes:
- \`/api/v1/auth\` — User registration, email OTP verification, login, token refresh, logout, and password reset
- \`/api/v1/product\` — Product catalog browsing and admin product/image management
- \`/api/v1/cart\` — Shopping cart lifecycle (currently resolved via \`x-session-id\`)
- \`/api/v1/order\` — Checkout, Paystack payment verification/webhook, customer orders, and admin order management
- \`/api/v1/dashboard\` — Admin analytics and revenue summary

---

### Authentication & Authorization Architecture
1. **JWT Bearer Access Token (\`bearerAuth\`)**:
   - Issued by \`POST /api/v1/auth/login\` and \`POST /api/v1/auth/refresh_token\`.
   - Expires after **1 hour** (\`1h\`).
   - Send via \`Authorization: Bearer <accessToken>\`.
   - Verified by \`verifyToken\` middleware, which loads the user (excluding \`password\`) onto \`req.user\`.
2. **HTTP-Only Refresh Cookie (\`refreshTokenCookie\`)**:
   - Issued as \`refreshToken\` cookie on login (**30 days** TTL, \`httpOnly: true\`, \`sameSite: "lax"\`, \`secure\` in production).
   - Validated against \`user.refreshToken\` in MongoDB on \`POST /api/v1/auth/refresh_token\`.
3. **Role-Based Access Control (RBAC)**:
   - Supported roles: \`user\` (default) and \`admin\`.
   - Admin endpoints enforce \`req.user.role === "admin"\` via \`isAdmin\` middleware or controller-level role checks.
4. **Authentication vs Authorization Failures**:
   - **\`401 Unauthorized\`**: Missing, expired, or mismatched credentials/tokens (e.g., missing \`Authorization\` header, expired JWT, invalid password, missing/invalid refresh cookie). *Implementation note*: malformed JWT signatures currently hit the generic \`catch\` block in \`verifyToken\` and return \`500\`.
   - **\`403 Forbidden\`**: Caller identity is known or guest context is missing/unauthorized for the target action (e.g., non-admin calling an admin route, accessing another session's order, or omitting \`x-session-id\` on cart/order endpoints).
5. **Guest Session Identity (\`sessionIdHeader\`)**:
   - Cart endpoints (\`/api/v1/cart/*\`) and customer order endpoints (\`/api/v1/order/checkout\`, \`/api/v1/order/\`, \`/api/v1/order/:id\`, \`/api/v1/order/:id/cancel\`) do **not** currently mount \`verifyToken\`. As a result, \`req.user\` is unset and these endpoints rely on the \`x-session-id\` request header.

---

### Global Rate Limiting & Security Controls
- **Global Rate Limiter**: Maximum **100 requests per 15 minutes** per IP across all routes (\`RateLimit-*\` standard headers enabled). Exceeding this returns HTTP \`429\` plain text.
- **Strict Auth Rate Limiter**: Maximum **5 requests per 60 minutes** per IP on \`/create_user\`, \`/resend_otp\`, and \`/forget_password\`.
- **Security Headers & Parsers**: Protected by \`helmet()\`, \`cors()\`, \`cookie-parser\`, and JSON body parsing with \`req.rawBody\` capture for Paystack webhook HMAC verification.
    `.trim(),
    contact: {
      name: "Backend Engineering Team",
    },
  },
  servers,
  tags: [
    {
      name: "Authentication",
      description:
        "Account registration, 6-character email OTP verification, JWT login, HTTP-only refresh token rotation, logout, and OTP password reset.",
    },
    {
      name: "Products",
      description:
        "Public product catalog retrieval and admin-restricted product creation, multipart Cloudinary image uploads, updates, and deletion.",
    },
    {
      name: "Cart",
      description:
        "Shopping cart operations (view, add item, increment/decrement quantity, remove item, clear cart) with stock validation and 14-day guest cart TTL.",
    },
    {
      name: "Orders & Payments",
      description:
        "Order checkout via Paystack initialization, Paystack webhook processing, payment verification, customer order history/cancellation, and admin order fulfillment.",
    },
    {
      name: "Admin Dashboard",
      description:
        "Admin-only aggregated platform metrics covering users, products, orders, paid/delivered revenue, order status breakdown, and recent orders.",
    },
  ],
  components: {
    securitySchemes,
    parameters,
    schemas,
    responses,
  },
};

const options = {
  definition: swaggerDefinition,
  apis: [path.join(__dirname, "../docs/paths/*.js")],
};

const swaggerSpec = swaggerJSDoc(options);

module.exports = swaggerSpec;
