# Backend Architecture, API Workflows & Technical Audit

This document complements the interactive OpenAPI 3.0.3 specification (`/api-docs`) with end-to-end multi-endpoint workflows, security analysis, error-handling coverage, and identified backend gaps derived from auditing the source code.

---

## 1. End-to-End API Workflows

### 1.1 User Registration, OTP Verification, Login & Token Refresh

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Auth as Auth Router (/api/v1/auth)
    participant DB as MongoDB (User)
    participant Mail as Gmail OAuth2

    Client->>Auth: POST /create_user { userName, email, password }
    Auth->>DB: User.findOne({ email })
    alt New email
        Auth->>DB: Create User (isVerified: false, otp, otpExpiresAt)
        Auth-->>Client: 201 Created
        Auth->>Mail: Send 6-char uppercase OTP email
    else Existing unverified email
        Auth->>DB: Update otp & otpExpiresAt
        Auth-->>Client: 200 OK (new OTP sent)
        Auth->>Mail: Send new OTP email
    else Existing verified email
        Auth-->>Client: 400 Email already exists
    end

    Client->>Auth: POST /verify_otp { email, otp }
    Auth->>DB: Validate otp === user.otp & otpExpiresAt >= now
    Auth->>DB: Set isVerified=true, clear otp & otpExpiresAt
    Auth-->>Client: 200 Account verified successfully

    Client->>Auth: POST /login { email, password }
    Auth->>DB: Verify user, isVerified=true, bcrypt.compare()
    Auth->>DB: Persist refreshToken (30d JWT)
    Auth-->>Client: 200 { accessToken (1h), data } + Set-Cookie: refreshToken (HttpOnly)

    Note over Client,Auth: After 1 hour when accessToken expires
    Client->>Auth: POST /refresh_token (Cookie: refreshToken)
    Auth->>DB: Verify JWT & match user.refreshToken
    Auth-->>Client: 200 { accessToken (new 1h JWT) }
```

**Failure & Recovery Paths**:
- If the OTP expires or email is lost, call `POST /api/v1/auth/resend_otp` (rate-limited to 5 req/hour per IP).
- If password is forgotten, call `POST /api/v1/auth/forget_password` followed by `POST /api/v1/auth/reset_password` (enforces 6–30 char password).
- Calling `POST /api/v1/auth/logout` clears the browser's `refreshToken` cookie.

---

### 1.2 Shopping Cart, Paystack Checkout & Order Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant Cart as Cart API (/api/v1/cart)
    participant Order as Order API (/api/v1/order)
    participant Paystack as Paystack API
    participant DB as MongoDB (Cart, Order, Product)

    Note over Customer,Cart: Customer generates & persists x-session-id header
    Customer->>Cart: POST /add { productId, quantity } (Header: x-session-id)
    Cart->>DB: Verify Product exists & newQty <= product.quantity
    Cart->>DB: Upsert Cart (14-day TTL expiryDate), recalc totals in pre-save
    Cart-->>Customer: 200 { cart }

    Customer->>Order: POST /checkout { email, shippingAddress, callback_url } (Header: x-session-id)
    Order->>DB: Load non-empty Cart & create Order (status: "pending")
    Order->>Paystack: POST /transaction/initialize (amount * 100 kobo, reference)
    Paystack-->>Order: { authorization_url }
    Order-->>Customer: 200 { authorization_url, reference, orderId }

    Customer->>Paystack: Completes payment on hosted checkout page

    par Asynchronous Webhook
        Paystack->>Order: POST /webhook { event: "charge.success", data: { reference } }
        Order->>DB: Order.status = "paid", store paystackResponse, clear Cart
        Order-->>Paystack: 200 "OK"
    and Synchronous Frontend Callback Verification
        Customer->>Order: GET /verify/:reference
        Order->>Paystack: GET /transaction/verify/:reference
        alt Not yet paid & Paystack status == "success"
            Order->>DB: Order.status = "paid", store paystackResponse, clear Cart
            Order-->>Customer: 200 { success: true, order }
        else Already marked paid by webhook
            Order-->>Customer: 200 { success: false, message: "Order already paid" }
        end
    end
```

**Additional Customer Order Actions** (all require `x-session-id` header):
- `GET /api/v1/order/` — Lists orders for the `x-session-id`.
- `GET /api/v1/order/:id` — Fetches single order after ownership check.
- `POST /api/v1/order/:id/cancel` — Cancels order **only if** `order.status === "pending"`.

---

### 1.3 Admin Product, Order Fulfillment & Dashboard Workflow

1. **Authenticate**: `POST /api/v1/auth/login` with an account having `role: "admin"` in MongoDB.
2. **Manage Catalog**:
   - `POST /api/v1/product/create_products` (`multipart/form-data` with up to 10 files under `images`, max 5 MB each; streamed to Cloudinary `July_Api` folder).
   - `PUT /api/v1/product/update_products/:id` (partial metadata update or full image replacement, destroying old Cloudinary images).
   - `DELETE /api/v1/product/delete_products/:id` (destroys Cloudinary images then deletes product document).
3. **Fulfill Orders**:
   - `GET /api/v1/order/admin/all` — Inspect all customer and guest orders.
   - `PATCH /api/v1/order/admin/:id/status` — Transition status (`pending`, `paid`, `failed`, `delivered`, `cancelled`).
4. **Monitor KPIs**:
   - `GET /api/v1/dashboard/admin/stats` — Fetch `totalUsers`, `totalProducts`, `totalOrders`, `totalRevenue` (`paid` + `delivered`), `orderStatusBreakdown`, and `recentOrders`.

---

## 2. Security Mechanisms Implemented

| Control | Implementation Details |
| --- | --- |
| **HTTP Security Headers** | `helmet()` applied globally in `app.js` (with targeted CSP adjustment on `/api-docs` so Swagger UI assets load over local HTTP). |
| **CORS** | `cors()` enabled globally in `app.js`. |
| **Global Rate Limiting** | `express-rate-limit` in `app.js`: max **100 requests per 15 minutes** per IP (`RateLimit-*` headers enabled). |
| **Auth Rate Limiting** | `registerRateLimiter` in `src/utils/rateLimiter.js`: max **5 requests per 60 minutes** per IP on `/create_user`, `/resend_otp`, `/forget_password`. |
| **Password Hashing** | `bcrypt.hash(password, 10)` on registration and password reset; `bcrypt.compare()` on login. |
| **JWT Authentication** | `verifyToken` verifies `Bearer` access tokens (`1h` expiry) using `JWT_SECRET`, loads user excluding `password`. |
| **HTTP-Only Refresh Cookies** | `refreshToken` signed with `REFRESH_SECRET` (`30d`), stored in MongoDB, and set with `httpOnly: true`, `sameSite: "lax"`, `secure: NODE_ENV === "production"`. |
| **Role-Based Access Control** | `isAdmin` middleware (`product` write routes) and controller role checks (`dashboard`, `order/admin/*`) restrict access to `role === "admin"`. |
| **Resource Ownership Checks** | `getOrderById` and `cancelOrder` verify `userId` or `sessionId` matches the target order before reading or cancelling. |
| **File Upload Validation** | Multer `memoryStorage` restricts uploads to field `images`, max 10 files, max 5 MB per file, MIME types `image/jpeg`, `image/jpg`, `image/png`, `application/pdf`. |
| **Input Validation** | Joi schemas validate auth registration, login, forget/reset password, and product creation payloads. |

---

## 3. Error Handling & Edge Cases Matrix

### Handled Scenarios
- Missing or expired JWT Bearer tokens (`401` via `verifyToken`)
- Non-admin users accessing admin endpoints (`403`, or `401` on `GET /api/v1/order/admin/all`)
- Joi validation errors (`400` on register/forget/reset/create_products; `401` on login)
- Duplicate verified email registration (`400`) and duplicate product names (`400`)
- Unverified account login attempt (`400`)
- Invalid or expired OTP (`400`)
- Missing `x-session-id` header (`403` on `/cart/add`, `/order/checkout`, `/order/`, `/order/:id`, `/order/:id/cancel`; `404` on `/cart/all_cart`, `/cart/increase`, `/cart/decrease`, `/cart/remove`, `/cart/clear`)
- Stock overflow when adding/increasing cart quantity (`400`)
- Cancelling non-pending orders (`400`)
- Rate limit exhaustion (`429` plain text)

### Unhandled / Quirky Edge Cases (Documented As-Is, Reported Below)
- Malformed JWT tokens (e.g., `JsonWebTokenError`) in `verifyToken` return `500` instead of `401`.
- Malformed MongoDB ObjectIds (`CastError`) in `:id` / `:productId` params return `500` instead of `400`/`404`.
- `GET /api/v1/product/:id` returns `200 { data: null }` instead of `404` when a valid ObjectId does not match a product.
- Multer upload errors (`LIMIT_FILE_SIZE`, `LIMIT_FILE_COUNT`, `Invalid file type`) have no Express error middleware and fall through to Express 5's default `500` handler.
- Missing `shippingAddress` required subfields during `POST /api/v1/order/checkout` trigger Mongoose `ValidationError` and return `500` instead of `400`.

---

## 4. Identified Backend Bugs, Security Gaps & Recommendations

> **Note**: Per documentation requirements, existing backend logic was **not** altered. These findings are reported separately for remediation by the engineering team.

### Critical & High Priority
1. **Paystack Webhook Signature Verification Bypass (`src/controllers/order.controller.js:103` & `src/utils/paystack.util.js:49`)**
   - `verifySignature` is defined as `async`, so it always returns a `Promise`. `paystackWebhook` calls `if (!verifySignature(req))` without `await`, which always evaluates to `false` (`!Promise === false`). Anyone can forge a `charge.success` webhook payload and mark unpaid orders as `paid`.
   - **Fix**: Remove `async` from `verifySignature` (it is synchronous HMAC computation) or `await verifySignature(req)`, and use `crypto.timingSafeEqual`.
2. **Missing `verifyToken` Middleware on Cart & Customer Order Routes (`src/routes/cart.router.js`, `src/routes/order.router.js`)**
   - `cart.controller.js` and `order.controller.js` check `req.user?._id` to prioritize logged-in users over `x-session-id`, but `verifyToken` is never mounted on those routes. As a result, logged-in users cannot access user-bound carts/orders via Bearer token alone.
   - **Fix**: Add an `optionalAuth` middleware on cart/customer order routes (or require `verifyToken` on authenticated user routes).
3. **Assignment to `const customerEmail` on Authenticated Checkout (`src/controllers/order.controller.js:44-48`)**
   - `const customerEmail = guestEmail;` followed by `if (userId) { ... customerEmail = user.email; }` will throw `TypeError: Assignment to constant variable` as soon as `req.user` is populated.
   - **Fix**: Change `const customerEmail` to `let customerEmail`.
4. **MongoDB Partial Index Conflict on Guest Carts (`src/models/cart.model.js:63-78`)**
   - `userId` and `sessionId` default to `null`, while the unique partial indexes use `{ $exists: true }`. Because a field with value `null` still satisfies `$exists: true`, inserting a second guest cart (`userId: null`) can trigger an `E11000 duplicate key error`.
   - **Fix**: Use `partialFilterExpression: { userId: { $type: "objectId" } }` and `{ sessionId: { $type: "string" } }`, or omit `null` defaults.
5. **Email Dispatch After Sending HTTP Response (`src/controllers/auth.controller.js:54-59, 76-81, 150-151, 267-269`)**
   - Controllers send `res.status(200/201).json(...)` *before* `await sendOtpEmail(...)`. If `sendOtpEmail` throws, the `catch` block attempts `res.status(500).json(...)` after headers are already sent (`ERR_HTTP_HEADERS_SENT`), and the user receives a success response even though the OTP email failed.
   - **Fix**: `await sendOtpEmail(...)` before sending the HTTP response (or handle background email errors cleanly without calling `res.status(500)`).

### Medium Priority (Security & Reliability)
6. **Admin Order Status Missing `refunded` (`src/controllers/order.controller.js:331` vs `src/models/order.model.js:51`)**: `orderSchema` allows `"refunded"`, but `updateOrderStatus` omits it from `validStatuses`.
7. **Invalid `populate("sessionId")` (`src/controllers/order.controller.js:304`)**: `getAllOrders` calls `.populate("sessionId", "sessionId")`, though `sessionId` is a plain `String`, not a Mongoose `ref`.
8. **Cart `increaseQuantity` Null Product Dereference (`src/controllers/cart.controller.js:124-127`)**: Does not check `if (!product)` before reading `product.quantity`.
9. **Inventory Not Decremented on Order Payment**: Neither `checkout`, `paystackWebhook`, nor `verifyOrderPayment` decrements `Product.quantity` after successful payment, allowing overselling.
10. **Verify Payment Status Code & Flag Inconsistency (`src/controllers/order.controller.js:247-251`)**: Returns HTTP `200` with `success: false` for `"Order already paid"`.
11. **JWT Error Status Code (`src/middlewares/tokenValidation.js:27-32`)**: Only `TokenExpiredError` returns `401`; `JsonWebTokenError` / `NotBeforeError` return `500`.
12. **Auth Security Hardening**:
    - `createUserAuth` does not enforce password complexity or minimum length (while `resetPasswordAuth` enforces 6–30 chars).
    - `logoutUser` does not clear `user.refreshToken` in MongoDB, so stolen refresh cookies remain valid for 30 days.
    - `verify_otp` and `reset_password` have no brute-force attempt limit or OTP rate limiter.
    - `cors()` is completely open (`*`) without an origin allowlist; `cors({ origin: ..., credentials: true })` is needed for cross-origin cookie-based refresh tokens.
    - Multer allows `application/pdf` in `fileFilter` on product `images`, which may not be intended for storefront image galleries, and lacks an Express error handler for `413 Payload Too Large` / `400 Invalid file type`.
    - `GET /api/v1/order/admin/all` returns `401` instead of `403` for non-admin authenticated users.
    - `GET /api/v1/product/get_all_products`, `GET /api/v1/order/`, and `GET /api/v1/order/admin/all` lack pagination (`page`, `limit`), filtering, and sorting.

---

## 5. Endpoint Coverage & Verification Report

**Total Registered Endpoints**: **28**  
**Total Documented Endpoints**: **28** (**100% coverage**)

| # | Module | Method | Full Route | Auth / Role | Operation ID | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Auth | `POST` | `/api/v1/auth/create_user` | Public (5 req/hr limit) | `registerUser` | Documented |
| 2 | Auth | `POST` | `/api/v1/auth/verify_otp` | Public | `verifyOtp` | Documented |
| 3 | Auth | `POST` | `/api/v1/auth/resend_otp` | Public (5 req/hr limit) | `resendOtp` | Documented |
| 4 | Auth | `POST` | `/api/v1/auth/login` | Public | `loginUser` | Documented |
| 5 | Auth | `POST` | `/api/v1/auth/logout` | Public | `logoutUser` | Documented |
| 6 | Auth | `POST` | `/api/v1/auth/refresh_token` | `refreshToken` cookie | `refreshAccessToken` | Documented |
| 7 | Auth | `POST` | `/api/v1/auth/forget_password` | Public (5 req/hr limit) | `forgetPassword` | Documented |
| 8 | Auth | `POST` | `/api/v1/auth/reset_password` | Public | `resetPassword` | Documented |
| 9 | Product | `GET` | `/api/v1/product/get_all_products` | Public | `getAllProducts` | Documented |
| 10 | Product | `GET` | `/api/v1/product/:id` | Public | `getSingleProduct` | Documented |
| 11 | Product | `POST` | `/api/v1/product/create_products` | Bearer JWT + `admin` | `createProduct` | Documented |
| 12 | Product | `PUT` | `/api/v1/product/update_products/:id` | Bearer JWT + `admin` | `updateProduct` | Documented |
| 13 | Product | `DELETE` | `/api/v1/product/delete_products/:id` | Bearer JWT + `admin` | `deleteProduct` | Documented |
| 14 | Cart | `GET` | `/api/v1/cart/all_cart` | `x-session-id` header | `getCart` | Documented |
| 15 | Cart | `POST` | `/api/v1/cart/add` | `x-session-id` header | `addToCart` | Documented |
| 16 | Cart | `PATCH` | `/api/v1/cart/increase/:productId` | `x-session-id` header | `increaseCartItemQuantity` | Documented |
| 17 | Cart | `PATCH` | `/api/v1/cart/decrease/:productId` | `x-session-id` header | `decreaseCartItemQuantity` | Documented |
| 18 | Cart | `DELETE` | `/api/v1/cart/remove/:productId` | `x-session-id` header | `removeFromCart` | Documented |
| 19 | Cart | `DELETE` | `/api/v1/cart/clear` | `x-session-id` header | `clearCart` | Documented |
| 20 | Order | `POST` | `/api/v1/order/checkout` | `x-session-id` header | `checkoutOrder` | Documented |
| 21 | Order | `POST` | `/api/v1/order/webhook` | Paystack webhook (`x-paystack-signature`) | `paystackWebhook` | Documented |
| 22 | Order | `GET` | `/api/v1/order/verify/:reference` | Public | `verifyOrderPayment` | Documented |
| 23 | Order | `GET` | `/api/v1/order/admin/all` | Bearer JWT + `admin` | `getAllOrdersAdmin` | Documented |
| 24 | Order | `PATCH` | `/api/v1/order/admin/:id/status` | Bearer JWT + `admin` | `updateOrderStatusAdmin` | Documented |
| 25 | Order | `GET` | `/api/v1/order/` | `x-session-id` header | `getCustomerOrders` | Documented |
| 26 | Order | `GET` | `/api/v1/order/:id` | `x-session-id` header (owner) | `getCustomerOrderById` | Documented |
| 27 | Order | `POST` | `/api/v1/order/:id/cancel` | `x-session-id` header (owner) | `cancelCustomerOrder` | Documented |
| 28 | Dashboard | `GET` | `/api/v1/dashboard/admin/stats` | Bearer JWT + `admin` | `getAdminDashboardStats` | Documented |
