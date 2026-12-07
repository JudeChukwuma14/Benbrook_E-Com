/**
 * @openapi
 * /api/v1/product/get_all_products:
 *   get:
 *     tags:
 *       - Products
 *     operationId: getAllProducts
 *     summary: Retrieve all products in the catalog
 *     description: |
 *       Fetches the complete list of products from MongoDB via `Product.find()`.
 *
 *       ### Pagination, Filtering & Sorting Note
 *       - This endpoint **does not currently implement** pagination (`page`, `limit`), search, filtering, or sorting query parameters. All products in the collection are returned in natural database order; empty collections return `data: []`.
 *
 *       ### Access & Permissions
 *       - **Access**: Public (no authentication required).
 *
 *       ### Execution Workflow
 *       1. Global rate limiter checks request quota.
 *       2. Controller executes `Product.find()`.
 *       3. Returns `200 OK` with `data` containing the array of `Product` documents.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/product/get_all_products
 *       ```
 *     responses:
 *       "200":
 *         description: All products retrieved (array may be empty if no products exist).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ProductListResponse"
 *             examples:
 *               withProducts:
 *                 summary: Non-empty product catalog
 *                 value:
 *                   message: Products fetched successfully
 *                   success: true
 *                   data:
 *                     - _id: 6753f1a2b4c9d80012ab3456
 *                       productName: Noise-Cancelling Wireless Headphones
 *                       price: 85000
 *                       description: Over-ear Bluetooth 5.3 headphones with 40-hour battery life.
 *                       images:
 *                         - https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                       category: Electronics
 *                       subCategory: Audio
 *                       brand: SoundWave
 *                       quantity: 25
 *                       createdAt: "2026-12-07T08:00:00.000Z"
 *                       updatedAt: "2026-12-07T08:15:00.000Z"
 *                       __v: 0
 *               emptyCatalog:
 *                 summary: Empty product catalog
 *                 value:
 *                   message: Products fetched successfully
 *                   success: true
 *                   data: []
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         description: Database query failure.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/MiddlewareErrorResponse"
 *             example:
 *               message: Internal server error
 *
 * /api/v1/product/{id}:
 *   get:
 *     tags:
 *       - Products
 *     operationId: getSingleProduct
 *     summary: Retrieve a single product by MongoDB ID
 *     description: |
 *       Fetches a single product document using `Product.findById(id)`.
 *
 *       ### Implementation Behavior Note
 *       - The controller does **not** return `404` when a syntactically valid 24-hex ObjectId has no matching document; instead, it returns `200 OK` with `data: null`.
 *       - Passing a malformed ObjectId causes a Mongoose `CastError` caught by the controller and returns `500 Internal server error`.
 *
 *       ### Access & Permissions
 *       - **Access**: Public.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/product/6753f1a2b4c9d80012ab3456
 *       ```
 *     parameters:
 *       - $ref: "#/components/parameters/ProductIdPath"
 *     responses:
 *       "200":
 *         description: Product lookup completed (`data` is the product object, or `null` if the valid ObjectId was not found).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ProductSingleResponse"
 *             examples:
 *               found:
 *                 summary: Product found
 *                 value:
 *                   message: Product fetched successfully
 *                   success: true
 *                   data:
 *                     _id: 6753f1a2b4c9d80012ab3456
 *                     productName: Noise-Cancelling Wireless Headphones
 *                     price: 85000
 *                     description: Over-ear Bluetooth 5.3 headphones with 40-hour battery life.
 *                     images:
 *                       - https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                     category: Electronics
 *                     subCategory: Audio
 *                     brand: SoundWave
 *                     quantity: 25
 *                     createdAt: "2026-12-07T08:00:00.000Z"
 *                     updatedAt: "2026-12-07T08:15:00.000Z"
 *                     __v: 0
 *               notFoundReturnsNull:
 *                 summary: Valid ObjectId not found in database
 *                 value:
 *                   message: Product fetched successfully
 *                   success: true
 *                   data: null
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         description: Malformed ObjectId (`CastError`) or database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/MiddlewareErrorResponse"
 *             example:
 *               message: Internal server error
 *
 * /api/v1/product/create_products:
 *   post:
 *     tags:
 *       - Products
 *     operationId: createProduct
 *     summary: Create a new product with optional Cloudinary image uploads (Admin)
 *     description: |
 *       Creates a new product record in MongoDB and optionally streams up to 10 uploaded files to Cloudinary under folder `July_Api`.
 *
 *       ### Access & Permissions
 *       - **Authentication**: Required (`Authorization: Bearer <accessToken>`).
 *       - **Role Required**: `admin` (`verifyToken` + `isAdmin` middlewares).
 *
 *       ### File Upload Rules (Multer)
 *       - Content-Type: `multipart/form-data`.
 *       - Upload field name: **`images`** (array of files).
 *       - Max file count: **10** files (`upload.array("images", 10)`).
 *       - Max file size: **5 MB** (`5 * 1024 * 1024` bytes) per file.
 *       - Allowed MIME types: `image/jpeg`, `image/jpg`, `image/png`, `application/pdf`.
 *       - Storage: In-memory buffer (`multer.memoryStorage()`), streamed directly to Cloudinary (`July_Api`).
 *       - *Note*: No custom Multer error middleware is registered in `app.js`; oversized files, unexpected field names, or unsupported MIME types fall through to Express's default error handler (`500`).
 *
 *       ### Execution Workflow
 *       1. `verifyToken` verifies the Bearer JWT and attaches `req.user`.
 *       2. `isAdmin` confirms `req.user.role === "admin"` (returns `403` otherwise).
 *       3. Multer `upload` parses multipart form fields into `req.body` and files into `req.files`.
 *       4. `productValidation(req.body)` checks required fields (`productName`, `price`, `description`, `category`, `subCategory`, `brand`, `quantity`).
 *       5. `Product.findOne({ productName })` prevents duplicate product names (`400` if exists).
 *       6. Each file in `req.files` (up to 10) is streamed to Cloudinary; `secure_url` values are collected into `images`.
 *       7. `Product.create(...)` persists the document and returns `201 Created`.
 *
 *       ### cURL Example (Multipart Upload)
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/product/create_products \
 *         -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>" \
 *         -F "productName=Noise-Cancelling Wireless Headphones" \
 *         -F "price=85000" \
 *         -F "description=Over-ear Bluetooth 5.3 headphones" \
 *         -F "category=Electronics" \
 *         -F "subCategory=Audio" \
 *         -F "brand=SoundWave" \
 *         -F "quantity=25" \
 *         -F "images=@./headphones-front.jpg" \
 *         -F "images=@./headphones-side.jpg"
 *       ```
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: "#/components/schemas/CreateProductMultipartRequest"
 *           encoding:
 *             images:
 *               contentType: image/jpeg, image/png, application/pdf
 *     responses:
 *       "201":
 *         description: Product created and images (if supplied) uploaded to Cloudinary.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ProductSingleResponse"
 *             example:
 *               message: Product created successfully
 *               success: true
 *               data:
 *                 _id: 6753f1a2b4c9d80012ab3456
 *                 productName: Noise-Cancelling Wireless Headphones
 *                 price: 85000
 *                 description: Over-ear Bluetooth 5.3 headphones
 *                 images:
 *                   - https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                 category: Electronics
 *                 subCategory: Audio
 *                 brand: SoundWave
 *                 quantity: 25
 *                 createdAt: "2026-12-07T08:00:00.000Z"
 *                 updatedAt: "2026-12-07T08:00:00.000Z"
 *                 __v: 0
 *       "400":
 *         description: Joi validation failure or duplicate `productName`.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingField:
 *                 value:
 *                   message: "\"productName\" is required"
 *                   success: false
 *               duplicateProduct:
 *                 value:
 *                   message: Product already exists
 *                   success: false
 *       "401":
 *         $ref: "#/components/responses/UnauthorizedTokenError"
 *       "403":
 *         $ref: "#/components/responses/ForbiddenAdminError"
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         description: Multer upload rejection, Cloudinary upload error, malformed JWT, or database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/MiddlewareErrorResponse"
 *             example:
 *               message: Internal server error
 *
 * /api/v1/product/update_products/{id}:
 *   put:
 *     tags:
 *       - Products
 *     operationId: updateProduct
 *     summary: Update a product and optionally replace its Cloudinary images (Admin)
 *     description: |
 *       Updates an existing product by ID. Supports both `multipart/form-data` (for replacing product images) and standard field updates.
 *
 *       ### Access & Permissions
 *       - **Authentication**: Required (`Authorization: Bearer <accessToken>`).
 *       - **Role Required**: `admin` (`verifyToken` + `isAdmin`).
 *
 *       ### Image Replacement Behavior
 *       - If at least one file is uploaded in `images`, the controller extracts Cloudinary `publicId`s from all existing `existingProduct.images`, destroys them in Cloudinary, uploads the new files (max 10, max 5 MB each), and sets `updates.images` to the new URLs.
 *       - If no files are uploaded, existing `images` remain untouched.
 *       - *Note*: `updateProduct` does **not** run `productValidation`, allowing partial field updates.
 *
 *       ### Execution Workflow
 *       1. `verifyToken` & `isAdmin` authenticate and authorize the admin user.
 *       2. Multer `upload` processes any incoming `images` files.
 *       3. `Product.findById(id)` checks existence (`404` if missing).
 *       4. If `req.files.length > 0`, deletes old Cloudinary assets and uploads replacement assets.
 *       5. `Product.findByIdAndUpdate(id, updates, { new: true })` persists updates and returns `200 OK`.
 *
 *       ### cURL Example (Partial Metadata Update Without New Images)
 *       ```bash
 *       curl -X PUT https://benbrook-e-com.onrender.com/api/v1/product/update_products/6753f1a2b4c9d80012ab3456 \
 *         -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>" \
 *         -F "price=92000" \
 *         -F "quantity=40"
 *       ```
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: "#/components/parameters/ProductIdPath"
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: "#/components/schemas/UpdateProductMultipartRequest"
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               productName:
 *                 type: string
 *               price:
 *                 type: number
 *               description:
 *                 type: string
 *               category:
 *                 type: string
 *               subCategory:
 *                 type: string
 *               brand:
 *                 type: string
 *               quantity:
 *                 type: number
 *           example:
 *             price: 92000
 *             quantity: 40
 *     responses:
 *       "200":
 *         description: Product updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ProductSingleResponse"
 *             example:
 *               message: Product updated successfully
 *               success: true
 *               data:
 *                 _id: 6753f1a2b4c9d80012ab3456
 *                 productName: Noise-Cancelling Wireless Headphones
 *                 price: 92000
 *                 description: Over-ear Bluetooth 5.3 headphones with 40-hour battery life.
 *                 images:
 *                   - https://res.cloudinary.com/demo/image/upload/v1765091234/July_Api/headphones-front.jpg
 *                 category: Electronics
 *                 subCategory: Audio
 *                 brand: SoundWave
 *                 quantity: 40
 *                 createdAt: "2026-12-07T08:00:00.000Z"
 *                 updatedAt: "2026-12-07T08:25:00.000Z"
 *                 __v: 0
 *       "401":
 *         $ref: "#/components/responses/UnauthorizedTokenError"
 *       "403":
 *         $ref: "#/components/responses/ForbiddenAdminError"
 *       "404":
 *         description: Product ID does not exist.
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
 *         description: Multer error, Cloudinary error, malformed ObjectId, or database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/MiddlewareErrorResponse"
 *             example:
 *               message: Internal server error
 *
 * /api/v1/product/delete_products/{id}:
 *   delete:
 *     tags:
 *       - Products
 *     operationId: deleteProduct
 *     summary: Delete a product and its Cloudinary images (Admin)
 *     description: |
 *       Permanently deletes a product from MongoDB and destroys all associated images stored on Cloudinary.
 *
 *       ### Access & Permissions
 *       - **Authentication**: Required (`Authorization: Bearer <accessToken>`).
 *       - **Role Required**: `admin` (`verifyToken` + `isAdmin`).
 *
 *       ### Execution Workflow
 *       1. `verifyToken` & `isAdmin` authenticate and authorize the admin user.
 *       2. `Product.findById(id)` checks that the product exists (`404` if not found).
 *       3. Iterates through `existingProduct.images`, extracts Cloudinary `publicId` via `extractPublicIdFromUrl`, and calls `cloudinary.uploader.destroy(publicId)`.
 *       4. Calls `Product.findByIdAndDelete(id)` and returns `200 OK`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X DELETE https://benbrook-e-com.onrender.com/api/v1/product/delete_products/6753f1a2b4c9d80012ab3456 \
 *         -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>"
 *       ```
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: "#/components/parameters/ProductIdPath"
 *     responses:
 *       "200":
 *         description: Product and all associated Cloudinary images deleted.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               message: Product and its images deleted successfully
 *               success: true
 *       "401":
 *         $ref: "#/components/responses/UnauthorizedTokenError"
 *       "403":
 *         $ref: "#/components/responses/ForbiddenAdminError"
 *       "404":
 *         description: Product not found.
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
 */
