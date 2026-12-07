/**
 * @openapi
 * /api/v1/order/checkout:
 *   post:
 *     tags:
 *       - Orders & Payments
 *     operationId: checkoutOrder
 *     summary: Create a pending order from the cart and initialize Paystack payment
 *     description: |
 *       Converts the caller's non-empty cart into a `pending` `Order` document with a unique payment reference (`ORDER-<16 hex chars>-<timestamp>`), initializes a Paystack transaction (converting `totalAmount` NGN to kobo via `amount * 100`), and returns the Paystack `authorization_url`.
 *
 *       ### Identity & Preconditions
 *       - **Identity**: `verifyToken` is **not** currently mounted on `/api/v1/order/checkout`, so callers must supply the `x-session-id` header matching a non-empty cart and provide `email` in the request body.
 *       - **Required Address Fields**: `orderSchema` requires `shippingAddress.addressLine1`, `city`, `state`, and `country` (`addressLine2` and `postalCode` are optional). Omitting required address fields causes a Mongoose `ValidationError` returning `500`.
 *       - **Cart Behavior**: The cart is **not** cleared during checkout; it is cleared only after payment succeeds via `/api/v1/order/webhook` or `/api/v1/order/verify/{reference}`.
 *
 *       ### Execution Workflow
 *       1. Resolves cart using `x-session-id` (`403` if missing).
 *       2. Validates `cart` exists and `cart.items.length > 0` (`400` if empty).
 *       3. Ensures `customerEmail` is present (`403` if missing).
 *       4. Generates unique `paymentReference` (`ORDER-<random8BytesHex>-<Date.now()>`).
 *       5. Persists `Order` with `status: "pending"`, copied `items`, `totalAmount`, and `shippingAddress`.
 *       6. Calls Paystack `POST https://api.paystack.co/transaction/initialize` with `amount * 100`, `reference`, `metadata: { orderId, sessionId }`, and optional `callback_url`.
 *       7. Returns `200 OK` with `authorization_url`, `reference`, and `orderId`.
 *
 *       ### Next Step
 *       Redirect the user to `authorization_url`. After payment, verify via `GET /api/v1/order/verify/{reference}` (or wait for Paystack's `POST /api/v1/order/webhook`).
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/order/checkout \
 *         -H "Content-Type: application/json" \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d" \
 *         -d '{"email":"chidi.nwosu@example.com","shippingAddress":{"addressLine1":"14 Admiralty Way, Lekki Phase 1","city":"Lagos","state":"Lagos","country":"Nigeria"},"callback_url":"https://shop.example.com/checkout/verify"}'
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/CheckoutRequest"
 *           examples:
 *             minimumCheckout:
 *               summary: Minimum valid checkout payload
 *               value:
 *                 email: chidi.nwosu@example.com
 *                 shippingAddress:
 *                   addressLine1: 14 Admiralty Way, Lekki Phase 1
 *                   city: Lagos
 *                   state: Lagos
 *                   country: Nigeria
 *             completeCheckout:
 *               summary: Complete checkout payload with optional fields
 *               value:
 *                 email: chidi.nwosu@example.com
 *                 shippingAddress:
 *                   addressLine1: 14 Admiralty Way, Lekki Phase 1
 *                   addressLine2: Suite 4B
 *                   city: Lagos
 *                   state: Lagos
 *                   postalCode: "106104"
 *                   country: Nigeria
 *                 callback_url: https://shop.example.com/checkout/verify
 *     responses:
 *       "200":
 *         description: Pending order created and Paystack payment session initialized.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/CheckoutResponse"
 *       "400":
 *         description: Cart does not exist or has no items.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Cart is empty
 *               success: false
 *       "403":
 *         description: Missing `x-session-id` header or missing customer `email`.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingSession:
 *                 value:
 *                   message: Provide an x-session-id header for guest cart or login
 *                   success: false
 *               missingEmail:
 *                 value:
 *                   message: Customer email is required
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         description: Mongoose shippingAddress validation failure or Paystack API error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Internal server error
 *               success: false
 *
 * /api/v1/order/webhook:
 *   post:
 *     tags:
 *       - Orders & Payments
 *     operationId: paystackWebhook
 *     summary: Receive and process Paystack payment webhook events
 *     description: |
 *       Webhook endpoint invoked by Paystack servers to notify the backend of transaction events.
 *
 *       ### Signature Verification & Implementation Note
 *       - Intended to verify `x-paystack-signature` (HMAC-SHA512 of `req.rawBody` using `PAYSTACK_SECRET_KEY`).
 *       - **Critical Implementation Note**: `verifySignature(req)` in `src/utils/paystack.util.js` is declared `async`, while `order.controller.js` calls `if (!verifySignature(req))` without `await`. Because a Promise object is truthy, `!Promise` evaluates to `false`, meaning signature rejection (`401`) is currently bypassed in code. Clients and security reviewers should be aware of this existing behavior.
 *
 *       ### Execution Workflow
 *       1. Evaluates `!verifySignature(req)` (intended `401` on invalid signature).
 *       2. Inspects `req.body.event`. Only `"charge.success"` mutates state; other events immediately return `200 OK`.
 *       3. Looks up `Order.findOne({ paymentReference: event.data.reference })` (`404` if not found).
 *       4. Idempotency check: if `order.status === "paid"`, returns `200 OK` without repeating updates.
 *       5. Sets `order.status = "paid"`, saves `order.paystackResponse = event.data`, and clears the linked `Cart`.
 *       6. Responds with plain text `OK` (`200`).
 *     security:
 *       - paystackSignature: []
 *     parameters:
 *       - name: x-paystack-signature
 *         in: header
 *         required: false
 *         description: HMAC-SHA512 hex signature of the raw JSON body generated by Paystack.
 *         schema:
 *           type: string
 *           example: 5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e...
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/PaystackWebhookEvent"
 *           examples:
 *             chargeSuccess:
 *               summary: Paystack charge.success event
 *               value:
 *                 event: charge.success
 *                 data:
 *                   reference: ORDER-9f8e7d6c5b4a3210-1765091234567
 *                   status: success
 *                   amount: 17000000
 *                   currency: NGN
 *             otherEvent:
 *               summary: Non-charge.success event (acknowledged without DB mutation)
 *               value:
 *                 event: transfer.success
 *                 data:
 *                   reference: TRF_123456
 *     responses:
 *       "200":
 *         description: Webhook processed or ignored idempotently.
 *         content:
 *           text/html:
 *             schema:
 *               type: string
 *               example: OK
 *       "401":
 *         description: Invalid webhook signature (intended when `verifySignature` resolves falsy).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Invalid webhook signature
 *               success: false
 *       "404":
 *         description: Order matching `event.data.reference` was not found.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: Order not found
 *                 order:
 *                   nullable: true
 *                   example: null
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/order/verify/{reference}:
 *   get:
 *     tags:
 *       - Orders & Payments
 *     operationId: verifyOrderPayment
 *     summary: Verify Paystack payment status for an order reference
 *     description: |
 *       Actively queries Paystack's Transaction Verify API for the given `paymentReference`, marks a successful order as `paid`, stores `paystackResponse`, and clears the customer's cart.
 *
 *       ### When to Call
 *       - Call from the frontend `callback_url` page after Paystack redirects the user back, or when polling payment completion.
 *
 *       ### Implementation Behavior Note
 *       - **Public endpoint** (no Bearer token or `x-session-id` required).
 *       - If `order.status === "paid"` (for example, already updated by webhook), it returns HTTP **`200`** with `success: false` and `message: "Order already paid"`.
 *
 *       ### Execution Workflow
 *       1. Queries `Order.findOne({ paymentReference: reference })` (`404` if missing).
 *       2. If `order.status === "paid"`, returns `200 { message: "Order already paid", success: false }`.
 *       3. Calls Paystack `GET https://api.paystack.co/transaction/verify/{reference}`.
 *       4. If `paystackResponse.status === "success"`: marks `order.status = "paid"`, persists `paystackResponse.data`, clears matching cart, and returns `200` with `order`.
 *       5. Otherwise returns `400 Payment verification failed`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/order/verify/ORDER-9f8e7d6c5b4a3210-1765091234567
 *       ```
 *     parameters:
 *       - $ref: "#/components/parameters/PaymentReferencePath"
 *     responses:
 *       "200":
 *         description: Payment verified successfully, or order was already marked as `paid`.
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: "#/components/schemas/OrderSingleResponse"
 *                 - $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               verifiedNow:
 *                 summary: Payment verified against Paystack
 *                 value:
 *                   message: Payment verified successfully
 *                   success: true
 *                   order:
 *                     _id: 6753f9c8b4c9d80012ab9999
 *                     userId: null
 *                     sessionId: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
 *                     items:
 *                       - productId: 6753f1a2b4c9d80012ab3456
 *                         quantity: 2
 *                         price: 85000
 *                         name: Noise-Cancelling Wireless Headphones
 *                     totalAmount: 170000
 *                     status: paid
 *                     paymentReference: ORDER-9f8e7d6c5b4a3210-1765091234567
 *                     shippingAddress:
 *                       addressLine1: 14 Admiralty Way, Lekki Phase 1
 *                       city: Lagos
 *                       state: Lagos
 *                       country: Nigeria
 *                     paystackResponse:
 *                       id: 4123456789
 *                       status: success
 *                       reference: ORDER-9f8e7d6c5b4a3210-1765091234567
 *                       amount: 17000000
 *                       currency: NGN
 *               alreadyPaid:
 *                 summary: Already verified or updated by webhook (returns 200 with success=false)
 *                 value:
 *                   message: Order already paid
 *                   success: false
 *       "400":
 *         description: Paystack reported a non-success transaction status (e.g., `abandoned` or `failed`).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Payment verification failed
 *               success: false
 *       "404":
 *         description: Order not found for the given payment reference.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Order not found
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/order/admin/all:
 *   get:
 *     tags:
 *       - Orders & Payments
 *     operationId: getAllOrdersAdmin
 *     summary: Retrieve all orders across all customers and guest sessions (Admin)
 *     description: |
 *       Fetches every order in the system sorted newest-first (`createdAt: -1`) with `userId` populated (`userName`, `email`).
 *
 *       ### Access & Permissions
 *       - **Authentication**: Required (`Authorization: Bearer <accessToken>`).
 *       - **Role Required**: `admin`.
 *       - *Implementation note*: Instead of `isAdmin` middleware (which returns `403`), the controller checks `req.user.role !== "admin"` and returns **`401 Unauthorized`**.
 *       - *Pagination note*: No pagination, filtering, or search query parameters are implemented.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/order/admin/all \
 *         -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>"
 *       ```
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       "200":
 *         description: All platform orders retrieved.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/OrderListResponse"
 *       "401":
 *         description: Missing/expired Bearer token (`verifyToken`) OR authenticated user does not have `admin` role (`controller`).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               noToken:
 *                 value:
 *                   message: Access denied. No token provided
 *               notAdmin:
 *                 value:
 *                   message: Unauthorized
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/order/admin/{id}/status:
 *   patch:
 *     tags:
 *       - Orders & Payments
 *     operationId: updateOrderStatusAdmin
 *     summary: Update an order's fulfillment or payment status (Admin)
 *     description: |
 *       Allows an administrator to update the status of any order by ID.
 *
 *       ### Access & Permissions
 *       - **Authentication**: Required (`Authorization: Bearer <accessToken>`).
 *       - **Role Required**: `admin` (controller returns `403 Admin access required` for non-admin users).
 *
 *       ### Business Rules
 *       - Accepted `status` values: `pending`, `paid`, `failed`, `delivered`, `cancelled`.
 *       - Although `refunded` exists in the Mongoose `orderSchema` enum, it is **not** included in the controller's `validStatuses` allowlist and will be rejected with `400 Invalid status`.
 *       - No state-machine transition restrictions are enforced (an admin can transition between any of the 5 allowed statuses).
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X PATCH https://benbrook-e-com.onrender.com/api/v1/order/admin/6753f9c8b4c9d80012ab9999/status \
 *         -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>" \
 *         -H "Content-Type: application/json" \
 *         -d '{"status":"delivered"}'
 *       ```
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: "#/components/parameters/OrderIdPath"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/UpdateOrderStatusRequest"
 *           examples:
 *             markDelivered:
 *               summary: Mark order as delivered
 *               value:
 *                 status: delivered
 *             markFailed:
 *               summary: Mark order as failed
 *               value:
 *                 status: failed
 *     responses:
 *       "200":
 *         description: Order status updated.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/OrderSingleResponse"
 *             example:
 *               success: true
 *               message: Order status updated successfully
 *               order:
 *                 _id: 6753f9c8b4c9d80012ab9999
 *                 status: delivered
 *                 totalAmount: 170000
 *                 paymentReference: ORDER-9f8e7d6c5b4a3210-1765091234567
 *       "400":
 *         description: Supplied `status` is not in `["pending", "paid", "failed", "delivered", "cancelled"]`.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Invalid status
 *               success: false
 *       "401":
 *         $ref: "#/components/responses/UnauthorizedTokenError"
 *       "403":
 *         $ref: "#/components/responses/ForbiddenAdminError"
 *       "404":
 *         description: Order ID not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Order not found
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/order/:
 *   get:
 *     tags:
 *       - Orders & Payments
 *     operationId: getCustomerOrders
 *     summary: Retrieve all orders belonging to the current session
 *     description: |
 *       Lists orders belonging to the caller sorted newest-first (`createdAt: -1`).
 *
 *       ### Identity Behavior
 *       - Because `verifyToken` is **not** mounted on `GET /api/v1/order/`, `req.user` is unset and callers must pass `x-session-id`.
 *       - Returns an empty `orders` array when no orders exist for the given `x-session-id`.
 *       - No pagination, filtering, or search query parameters are implemented.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/order/ \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *     responses:
 *       "200":
 *         description: Customer orders retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/OrderListResponse"
 *       "403":
 *         description: Missing `x-session-id` header.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Provide an x-session-id header for guest cart or login
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/order/{id}:
 *   get:
 *     tags:
 *       - Orders & Payments
 *     operationId: getCustomerOrderById
 *     summary: Retrieve a single order by ID with ownership check
 *     description: |
 *       Fetches a single order by MongoDB ObjectId after verifying that the order belongs to the caller's `x-session-id`.
 *
 *       ### Access & Ownership Rules
 *       - Requires `x-session-id` header (since `verifyToken` is not mounted on this route).
 *       - Verifies `order.sessionId === sessionId` (`403` if the order belongs to a different user or session).
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/order/6753f9c8b4c9d80012ab9999 \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *       - $ref: "#/components/parameters/OrderIdPath"
 *     responses:
 *       "200":
 *         description: Order fetched successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/OrderSingleResponse"
 *       "403":
 *         description: Missing `x-session-id` header or order belongs to a different session/user.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingIdentity:
 *                 value:
 *                   message: Provide an x-session-id header for guest cart or login
 *                   success: false
 *               notOwner:
 *                 value:
 *                   message: You are not authorized to view this order
 *                   success: false
 *       "404":
 *         description: Order ID does not exist.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Order not found
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/order/{id}/cancel:
 *   post:
 *     tags:
 *       - Orders & Payments
 *     operationId: cancelCustomerOrder
 *     summary: Cancel a pending order owned by the current session
 *     description: |
 *       Transitions an order's status from `pending` to `cancelled` after verifying ownership.
 *
 *       ### Business Rules
 *       - Requires `x-session-id` header (since `verifyToken` is not mounted on this route).
 *       - Caller must own the order (`order.sessionId === sessionId`).
 *       - **Status precondition**: Only orders currently in `pending` status can be cancelled. Orders in `paid`, `delivered`, `cancelled`, `failed`, or `refunded` status return `400 Only pending orders can be cancelled`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/order/6753f9c8b4c9d80012ab9999/cancel \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *       - $ref: "#/components/parameters/OrderIdPath"
 *     responses:
 *       "200":
 *         description: Pending order transitioned to `cancelled`.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/OrderSingleResponse"
 *             example:
 *               success: true
 *               message: Order cancelled successfully
 *               order:
 *                 _id: 6753f9c8b4c9d80012ab9999
 *                 status: cancelled
 *                 totalAmount: 170000
 *                 paymentReference: ORDER-9f8e7d6c5b4a3210-1765091234567
 *       "400":
 *         description: Order is not in `pending` status and cannot be cancelled.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Only pending orders can be cancelled
 *               success: false
 *       "403":
 *         description: Missing `x-session-id` header or caller does not own the order.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingIdentity:
 *                 value:
 *                   message: Provide an x-session-id header or login
 *                   success: false
 *               notOwner:
 *                 value:
 *                   message: Access denied
 *                   success: false
 *       "404":
 *         description: Order ID does not exist.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Order not found
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 */
