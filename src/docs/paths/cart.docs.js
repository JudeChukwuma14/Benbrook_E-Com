/**
 * @openapi
 * /api/v1/cart/all_cart:
 *   get:
 *     tags:
 *       - Cart
 *     operationId: getCart
 *     summary: Retrieve the active shopping cart
 *     description: |
 *       Fetches the shopping cart resolved from the caller's identity.
 *
 *       ### Identity Resolution Behavior (Important)
 *       - Although `resolveCart(req)` checks `req.user?._id` before `req.headers["x-session-id"]`, `verifyToken` is **not** currently mounted on `/api/v1/cart/*` routes. Consequently, `req.user` is always `undefined`, and callers **must** provide the `x-session-id` header.
 *       - If no cart document exists yet for the supplied `x-session-id`, the endpoint returns HTTP `200` with an empty `data` payload (`items: []`, `totalAmount: 0`, `itemCount: 0`) rather than creating an empty database record.
 *       - Note the response envelope asymmetry: an existing cart is returned under `cart`, whereas a non-existent cart returns an empty summary under `data`.
 *
 *       ### Execution Workflow
 *       1. `resolveCart(req)` checks `x-session-id` header (`404` if missing).
 *       2. Queries `Cart.findOne({ sessionId })`.
 *       3. Returns `200` with empty `data` if `cart` is `null`, or `200` with full `cart` document if found.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/cart/all_cart \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *     responses:
 *       "200":
 *         description: Active cart fetched or empty cart placeholder returned.
 *         content:
 *           application/json:
 *             schema:
 *               oneOf:
 *                 - $ref: "#/components/schemas/CartResponse"
 *                 - $ref: "#/components/schemas/EmptyCartResponse"
 *             examples:
 *               populatedCart:
 *                 summary: Existing cart with items
 *                 value:
 *                   success: true
 *                   message: Cart fetched successfully
 *                   cart:
 *                     _id: 6753f3e0b4c9d80012ab3999
 *                     userId: null
 *                     sessionId: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
 *                     items:
 *                       - _id: 6753f400b4c9d80012ab4001
 *                         productId: 6753f1a2b4c9d80012ab3456
 *                         quantity: 2
 *                         price: 85000
 *                         name: Noise-Cancelling Wireless Headphones
 *                         image: https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                         createdAt: "2026-12-07T08:30:00.000Z"
 *                         updatedAt: "2026-12-07T08:35:00.000Z"
 *                     totalAmount: 170000
 *                     itemCount: 2
 *                     expiryDate: "2026-12-21T08:30:00.000Z"
 *                     createdAt: "2026-12-07T08:30:00.000Z"
 *                     updatedAt: "2026-12-07T08:35:00.000Z"
 *                     __v: 1
 *               emptyCart:
 *                 summary: No cart document created yet
 *                 value:
 *                   message: Cart is empty
 *                   success: true
 *                   data:
 *                     items: []
 *                     totalAmount: 0
 *                     itemCount: 0
 *       "404":
 *         description: Missing `x-session-id` header.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Provide valid cart identity
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/cart/add:
 *   post:
 *     tags:
 *       - Cart
 *     operationId: addToCart
 *     summary: Add a product to the cart or increment its quantity
 *     description: |
 *       Adds a product to the caller's cart (creating a new 14-day TTL guest cart if none exists) or increments the existing line item's quantity, enforcing available product stock (`product.quantity`).
 *
 *       ### Business Rules & Side Effects
 *       - `quantity` defaults to `1` when omitted and must be `>= 1`.
 *       - Product must exist in the `products` collection.
 *       - If the product is already in the cart, `newQty = existingItem.quantity + quantity`; otherwise `newQty = quantity`.
 *       - Fails with `400` if `newQty > product.quantity`.
 *       - On new cart creation for a guest session, `expiryDate` is set to **14 days** from creation and managed by a MongoDB TTL index (`expireAfterSeconds: 0`).
 *       - On adding a new item, snapshots `product.price`, `product.productName`, and `product.images[0] ?? ""` into the cart item.
 *       - `cartSchema.pre("save")` automatically recalculates `totalAmount` and `itemCount`.
 *
 *       ### Execution Workflow
 *       1. Validates `productId` presence and `quantity >= 1`.
 *       2. Fetches `Product.findById(productId)` (`404` if not found).
 *       3. Resolves cart identity (`403` if `x-session-id` is missing).
 *       4. Instantiates a new `Cart` with 14-day `expiryDate` if none exists.
 *       5. Validates cumulative quantity against `product.quantity`.
 *       6. Updates or pushes item, saves cart (triggering totals recalculation), and returns `200 OK`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/cart/add \
 *         -H "Content-Type: application/json" \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d" \
 *         -d '{"productId":"6753f1a2b4c9d80012ab3456","quantity":2}'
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
 *             $ref: "#/components/schemas/AddToCartRequest"
 *           examples:
 *             minimumRequest:
 *               summary: Minimum valid request (quantity defaults to 1)
 *               value:
 *                 productId: 6753f1a2b4c9d80012ab3456
 *             withQuantity:
 *               summary: Explicit quantity
 *               value:
 *                 productId: 6753f1a2b4c9d80012ab3456
 *                 quantity: 2
 *     responses:
 *       "200":
 *         description: Product added to cart and totals recalculated.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/CartResponse"
 *             example:
 *               success: true
 *               message: Item added to cart successfully
 *               cart:
 *                 _id: 6753f3e0b4c9d80012ab3999
 *                 userId: null
 *                 sessionId: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
 *                 items:
 *                   - _id: 6753f400b4c9d80012ab4001
 *                     productId: 6753f1a2b4c9d80012ab3456
 *                     quantity: 2
 *                     price: 85000
 *                     name: Noise-Cancelling Wireless Headphones
 *                     image: https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                 totalAmount: 170000
 *                 itemCount: 2
 *                 expiryDate: "2026-12-21T08:30:00.000Z"
 *       "400":
 *         description: Missing `productId`, `quantity < 1`, or requested quantity exceeds available product stock.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingProductId:
 *                 value:
 *                   message: Product ID is required
 *                   success: false
 *               invalidQuantity:
 *                 value:
 *                   message: Quantity must be at least 1
 *                   success: false
 *               insufficientStock:
 *                 value:
 *                   message: Available stock is only 25. You requested 30
 *                   success: false
 *       "403":
 *         description: Missing `x-session-id` header (note exact double-space wording in controller).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: "Provide an x-session-id header for  guest cart"
 *               success: false
 *       "404":
 *         description: Product does not exist.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Product not found
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/cart/increase/{productId}:
 *   patch:
 *     tags:
 *       - Cart
 *     operationId: increaseCartItemQuantity
 *     summary: Increment quantity of a cart item by 1
 *     description: |
 *       Increments the quantity of an existing item in the cart by `1` after validating that current item quantity is strictly below `product.quantity`.
 *
 *       ### Execution Workflow
 *       1. Resolves cart identity via `x-session-id` (`404` if missing).
 *       2. Ensures cart exists (`404` if missing) and contains `productId` (`404` if absent).
 *       3. Queries `Product.findById(productId)` and checks `item.quantity >= product.quantity` (`400` if stock limit reached).
 *       4. Increments `item.quantity += 1`, saves cart (recalculating `totalAmount` and `itemCount`), and returns `200 OK`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X PATCH https://benbrook-e-com.onrender.com/api/v1/cart/increase/6753f1a2b4c9d80012ab3456 \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *       - $ref: "#/components/parameters/CartProductIdPath"
 *     responses:
 *       "200":
 *         description: Item quantity increased by 1.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/CartResponse"
 *             example:
 *               success: true
 *               message: Item quantity increased successfully
 *               cart:
 *                 _id: 6753f3e0b4c9d80012ab3999
 *                 userId: null
 *                 sessionId: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
 *                 items:
 *                   - _id: 6753f400b4c9d80012ab4001
 *                     productId: 6753f1a2b4c9d80012ab3456
 *                     quantity: 3
 *                     price: 85000
 *                     name: Noise-Cancelling Wireless Headphones
 *                     image: https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                 totalAmount: 255000
 *                 itemCount: 3
 *                 expiryDate: "2026-12-21T08:30:00.000Z"
 *       "400":
 *         description: Item quantity has already reached available product stock.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Available stock is only 25. You requested 25
 *               success: false
 *       "404":
 *         description: Missing `x-session-id`, cart not found, or product not in cart.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingIdentity:
 *                 value:
 *                   message: Provide valid cart identity
 *                   success: false
 *               cartNotFound:
 *                 value:
 *                   message: Cart not found
 *                   success: false
 *               productNotInCart:
 *                 value:
 *                   message: Product not found in cart
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/cart/decrease/{productId}:
 *   patch:
 *     tags:
 *       - Cart
 *     operationId: decreaseCartItemQuantity
 *     summary: Decrement quantity of a cart item by 1 (or remove if 1)
 *     description: |
 *       Decrements the quantity of an item in the cart by `1`. If the item's current quantity is `<= 1`, the item is automatically removed from the cart instead.
 *
 *       ### Execution Workflow
 *       1. Resolves cart identity via `x-session-id` (`404` if missing).
 *       2. Ensures cart exists (`404`) and contains `productId` (`404`).
 *       3. If `item.quantity <= 1`, removes the item via `cart.removeProduct(productId)` and responds `"Item removed from cart successfully"`.
 *       4. Otherwise decrements `item.quantity -= 1`, saves cart, and responds `"Item quantity decreased successfully"`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X PATCH https://benbrook-e-com.onrender.com/api/v1/cart/decrease/6753f1a2b4c9d80012ab3456 \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *       - $ref: "#/components/parameters/CartProductIdPath"
 *     responses:
 *       "200":
 *         description: Item quantity decreased or item removed when quantity reached 0.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/CartResponse"
 *             examples:
 *               decreased:
 *                 summary: Quantity was > 1 (decremented)
 *                 value:
 *                   success: true
 *                   message: Item quantity decreased successfully
 *                   cart:
 *                     _id: 6753f3e0b4c9d80012ab3999
 *                     userId: null
 *                     sessionId: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
 *                     items:
 *                       - _id: 6753f400b4c9d80012ab4001
 *                         productId: 6753f1a2b4c9d80012ab3456
 *                         quantity: 1
 *                         price: 85000
 *                         name: Noise-Cancelling Wireless Headphones
 *                         image: https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                     totalAmount: 85000
 *                     itemCount: 1
 *               removedAtZero:
 *                 summary: Quantity was 1 (item removed)
 *                 value:
 *                   success: true
 *                   message: Item removed from cart successfully
 *                   cart:
 *                     _id: 6753f3e0b4c9d80012ab3999
 *                     userId: null
 *                     sessionId: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
 *                     items: []
 *                     totalAmount: 0
 *                     itemCount: 0
 *       "404":
 *         description: Missing `x-session-id`, cart not found, or product not in cart.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingIdentity:
 *                 value:
 *                   message: Provide valid cart identity
 *                   success: false
 *               cartNotFound:
 *                 value:
 *                   message: Cart not found
 *                   success: false
 *               productNotInCart:
 *                 value:
 *                   message: Product not found in cart
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/cart/remove/{productId}:
 *   delete:
 *     tags:
 *       - Cart
 *     operationId: removeFromCart
 *     summary: Remove a specific product line item from the cart
 *     description: |
 *       Removes all units of the specified `productId` from the cart regardless of quantity and recalculates cart totals.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X DELETE https://benbrook-e-com.onrender.com/api/v1/cart/remove/6753f1a2b4c9d80012ab3456 \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *       - $ref: "#/components/parameters/CartProductIdPath"
 *     responses:
 *       "200":
 *         description: Line item removed and cart saved.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/CartResponse"
 *             example:
 *               success: true
 *               message: Item removed from cart successfully
 *               cart:
 *                 _id: 6753f3e0b4c9d80012ab3999
 *                 userId: null
 *                 sessionId: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
 *                 items: []
 *                 totalAmount: 0
 *                 itemCount: 0
 *       "404":
 *         description: Missing `x-session-id`, cart not found, or product not in cart.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingIdentity:
 *                 value:
 *                   message: Provide valid cart identity
 *                   success: false
 *               cartNotFound:
 *                 value:
 *                   message: Cart not found
 *                   success: false
 *               productNotInCart:
 *                 value:
 *                   message: Product not found in cart
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/cart/clear:
 *   delete:
 *     tags:
 *       - Cart
 *     operationId: clearCart
 *     summary: Remove all items from the cart
 *     description: |
 *       Clears all items in the resolved cart (`items = []`, `totalAmount = 0`, `itemCount = 0`) and persists the empty cart document.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X DELETE https://benbrook-e-com.onrender.com/api/v1/cart/clear \
 *         -H "x-session-id: guest-sess-9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 *       ```
 *     security:
 *       - sessionIdHeader: []
 *     parameters:
 *       - $ref: "#/components/parameters/SessionIdHeaderRequired"
 *     responses:
 *       "200":
 *         description: Cart cleared successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               success: true
 *               message: Cart cleared successfully
 *       "404":
 *         description: Missing `x-session-id` or cart not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingIdentity:
 *                 value:
 *                   message: Provide valid cart identity
 *                   success: false
 *               cartNotFound:
 *                 value:
 *                   message: Cart not found
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 */
