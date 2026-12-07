/**
 * @openapi
 * /api/v1/auth/create_user:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: registerUser
 *     summary: Register a new user account and send verification OTP
 *     description: |
 *       Creates a new unverified user account (with default role `user`) or regenerates an OTP for an existing unverified email, then dispatches a 6-character uppercase alphanumeric OTP email via Gmail OAuth2 (`otpVerification.ejs`).
 *
 *       ### Purpose & When to Call
 *       - Call this endpoint from the signup screen to register a customer account.
 *       - If the user previously signed up but never verified their OTP, calling this endpoint again with the same email generates a fresh OTP and returns HTTP `200` instead of `201`.
 *
 *       ### Access & Permissions
 *       - **Access**: Public (no authentication token required).
 *       - **Rate Limit**: Subject to both global limiter (100 req / 15 min) and `registerRateLimiter` (**5 requests per 60 minutes** per IP).
 *
 *       ### Execution Workflow
 *       1. Client submits `userName`, `email`, and `password` as `application/json`.
 *       2. Global rate limiter and `registerRateLimiter` (5 req/hour) evaluate the client IP.
 *       3. `createUserAuth` Joi schema validates that `userName`, `email`, and `password` are present and `email` is valid.
 *       4. `User.findOne({ email })` checks for an existing account:
 *          - If verified (`isVerified: true`), rejects with `400 Email already exists`.
 *          - If unverified (`isVerified: false`), generates a new 6-char uppercase alphanumeric OTP, updates `otp` and `otpExpiresAt` (`now + OTP_EXPIRY_MINUTES`), saves, responds `200`, and sends the verification email.
 *       5. For a new email, `bcrypt.hash(password, 10)` hashes the password, a 6-char OTP is generated, and `User.create(...)` persists the record with `isVerified: false` and `role: "user"`.
 *       6. Responds `201 Created` and triggers `sendOtpEmail(...)`.
 *
 *       ### Next Step
 *       Prompt the user to enter the emailed OTP and call `POST /api/v1/auth/verify_otp`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/auth/create_user \
 *         -H "Content-Type: application/json" \
 *         -d '{"userName":"Amina Okafor","email":"amina.okafor@example.com","password":"StrongPass!2026"}'
 *       ```
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/RegisterUserRequest"
 *           examples:
 *             newRegistration:
 *               summary: New user registration (minimum & complete valid request)
 *               value:
 *                 userName: Amina Okafor
 *                 email: amina.okafor@example.com
 *                 password: StrongPass!2026
 *     responses:
 *       "201":
 *         description: New user account created in unverified state and OTP email dispatched.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               message: User created successfully, check email for verification
 *               success: true
 *       "200":
 *         description: "Email already existed in an unverified state (`isVerified: false`); a fresh OTP was generated and emailed."
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               message: Account pending verification - new OTP sent
 *               success: true
 *       "400":
 *         description: Joi validation failed or the email belongs to an already-verified account.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               duplicateVerifiedEmail:
 *                 summary: Email already registered and verified
 *                 value:
 *                   message: Email already exists
 *                   success: false
 *               validationError:
 *                 summary: Missing or invalid field
 *                 value:
 *                   message: "\"email\" must be a valid email"
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         description: Database or email dispatch failure before response completion.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: "Internal server error"
 *               success: false
 *
 * /api/v1/auth/verify_otp:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: verifyOtp
 *     summary: Verify user email address using 6-character OTP
 *     description: |
 *       Validates the OTP emailed during registration or OTP resend, marks the user account as verified (`isVerified: true`), and clears `otp` and `otpExpiresAt`.
 *
 *       ### Purpose & When to Call
 *       - Call immediately after the user enters the 6-character code from their verification email.
 *       - An account **cannot log in** (`POST /api/v1/auth/login`) until this endpoint succeeds.
 *
 *       ### Execution Workflow
 *       1. Controller checks that both `email` and `otp` are truthy in `req.body`.
 *       2. Fetches `User.findOne({ email })`.
 *       3. Rejects if user does not exist or `user.isVerified` is already `true`.
 *       4. Compares `user.otp === otp` (exact string match; OTP characters are uppercase A-Z and digits 0-9).
 *       5. Verifies `user.otpExpiresAt` exists and is in the future (`>= new Date()`).
 *       6. Sets `isVerified = true`, clears `otp` and `otpExpiresAt`, saves user, and returns `200 OK`.
 *
 *       ### Next Step
 *       Call `POST /api/v1/auth/login` to obtain a JWT `accessToken` and `refreshToken` cookie.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/auth/verify_otp \
 *         -H "Content-Type: application/json" \
 *         -d '{"email":"amina.okafor@example.com","otp":"A7K9M2"}'
 *       ```
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/VerifyOtpRequest"
 *           example:
 *             email: amina.okafor@example.com
 *             otp: A7K9M2
 *     responses:
 *       "200":
 *         description: Account verified successfully; user can now log in.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               message: Account verified successfully
 *               success: true
 *       "400":
 *         description: Missing fields, user not found, already verified, invalid OTP, or expired OTP.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingFields:
 *                 value:
 *                   message: Email and OTP are required
 *                   success: false
 *               userNotFound:
 *                 value:
 *                   message: User not found
 *                   success: false
 *               alreadyVerified:
 *                 value:
 *                   message: User is already verified
 *                   success: false
 *               invalidOtp:
 *                 value:
 *                   message: Invalid OTP
 *                   success: false
 *               expiredOtp:
 *                 value:
 *                   message: OTP has expired
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/auth/resend_otp:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: resendOtp
 *     summary: Resend email verification OTP for an unverified account
 *     description: |
 *       Generates a new 6-character uppercase alphanumeric OTP, overwrites `otp` and `otpExpiresAt`, and sends a new verification email.
 *
 *       ### Access & Rate Limiting
 *       - **Access**: Public.
 *       - **Rate Limit**: Protected by `registerRateLimiter` (**5 requests per 60 minutes** per IP) and global limiter.
 *
 *       ### Business Rules
 *       - Only works for existing accounts where `isVerified` is `false`.
 *       - Invalidates any previously issued OTP by overwriting `user.otp`.
 *
 *       ### Execution Workflow
 *       1. `registerRateLimiter` checks IP request count.
 *       2. Controller verifies `email` is present in `req.body`.
 *       3. Queries `User.findOne({ email })`; returns `400` if absent or already verified.
 *       4. Generates new OTP and `otpExpiresAt`, saves document, responds `200 OK`, and calls `sendOtpEmail`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/auth/resend_otp \
 *         -H "Content-Type: application/json" \
 *         -d '{"email":"amina.okafor@example.com"}'
 *       ```
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/ResendOtpRequest"
 *           example:
 *             email: amina.okafor@example.com
 *     responses:
 *       "200":
 *         description: New OTP generated and sent to the user's email.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               message: OTP sent successfully
 *               success: true
 *       "400":
 *         description: Missing email, user does not exist, or user is already verified.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingEmail:
 *                 value:
 *                   message: Email is required
 *                   success: false
 *               userNotFound:
 *                 value:
 *                   message: User not found
 *                   success: false
 *               alreadyVerified:
 *                 value:
 *                   message: User is already verified
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/auth/login:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: loginUser
 *     summary: Authenticate user and issue JWT access token & refresh cookie
 *     description: |
 *       Validates user credentials, enforces email verification (`isVerified: true`), issues a 1-hour JWT `accessToken` in the JSON body, persists a 30-day JWT `refreshToken` on the `User` document, and sets an HTTP-only `refreshToken` cookie.
 *
 *       ### Implementation Behavior Note
 *       - If Joi validation (`loginUserAuth`) fails on `req.body`, the controller returns HTTP **`401`** (not `400`).
 *       - If the account is not verified (`isVerified: false`), it returns HTTP **`400`**.
 *       - The returned `data` object contains `{ id, userName, email }` (it does not include `role`).
 *       - Browsers must send `credentials: "include"` (or equivalent) so the `refreshToken` cookie is stored and later sent to `POST /api/v1/auth/refresh_token`.
 *
 *       ### Execution Workflow
 *       1. `loginUserAuth` Joi schema validates `email` and `password` (returns `401` on validation failure).
 *       2. Queries `User.findOne({ email })` (returns `401` if not found).
 *       3. Checks `checkUser.isVerified` (returns `400` if `false`).
 *       4. Compares plaintext `password` with `checkUser.password` using `bcrypt.compare` (returns `401` on mismatch).
 *       5. Signs `accessToken` (`JWT_SECRET`, `1h`) and `refreshTokenCookie` (`REFRESH_SECRET`, `30d`).
 *       6. Stores `refreshTokenCookie` in `user.refreshToken` (`save({ validateBeforeSave: false })`).
 *       7. Sets `Set-Cookie: refreshToken=...; HttpOnly; SameSite=Lax; Max-Age=2592000` (`Secure` in production) and returns `200 OK`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -i -c cookies.txt -X POST https://benbrook-e-com.onrender.com/api/v1/auth/login \
 *         -H "Content-Type: application/json" \
 *         -d '{"email":"amina.okafor@example.com","password":"StrongPass!2026"}'
 *       ```
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/LoginRequest"
 *           examples:
 *             customerLogin:
 *               summary: Customer login
 *               value:
 *                 email: amina.okafor@example.com
 *                 password: StrongPass!2026
 *             adminLogin:
 *               summary: Admin login (to access admin product/order/dashboard routes)
 *               value:
 *                 email: admin@example.com
 *                 password: AdminPassword!2026
 *     responses:
 *       "200":
 *         description: Login succeeded; access token returned in JSON and refresh token set as an HTTP-only cookie.
 *         headers:
 *           Set-Cookie:
 *             description: HTTP-only `refreshToken` cookie valid for 30 days.
 *             schema:
 *               type: string
 *               example: refreshToken=eyJhbGciOi...; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/LoginResponse"
 *       "400":
 *         description: Account exists and credentials format is valid, but email has not been verified yet.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: Account is not verified
 *               success: false
 *       "401":
 *         description: Joi validation error, unknown email, or wrong password.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               validationFailure:
 *                 value:
 *                   message: "\"email\" must be a valid email"
 *                   success: false
 *               userNotFound:
 *                 value:
 *                   message: User does not exist
 *                   success: false
 *               invalidPassword:
 *                 value:
 *                   message: Invalid password
 *                   success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/auth/logout:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: logoutUser
 *     summary: Clear the refreshToken HTTP-only cookie
 *     description: |
 *       Clears the client's `refreshToken` cookie via `res.clearCookie("refreshToken")`.
 *
 *       ### Implementation Behavior Note
 *       - Public synchronous endpoint (no `verifyToken` required, no request body).
 *       - Clears the browser cookie only; it does **not** revoke `user.refreshToken` in MongoDB or invalidate existing 1-hour `accessToken` JWTs (frontend should discard the stored `accessToken` in memory/state).
 *
 *       ### cURL Example
 *       ```bash
 *       curl -b cookies.txt -c cookies.txt -X POST https://benbrook-e-com.onrender.com/api/v1/auth/logout
 *       ```
 *     responses:
 *       "200":
 *         description: Refresh cookie cleared.
 *         headers:
 *           Set-Cookie:
 *             description: Expired `refreshToken` cookie directive.
 *             schema:
 *               type: string
 *               example: refreshToken=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               success: true
 *               message: Logged out successfully
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *
 * /api/v1/auth/refresh_token:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: refreshAccessToken
 *     summary: Issue a new 1-hour JWT access token using refresh cookie
 *     description: |
 *       Reads the `refreshToken` HTTP-only cookie, verifies its JWT signature against `REFRESH_SECRET`, confirms it matches the token stored on the user record in MongoDB, and returns a new 1-hour `accessToken`.
 *
 *       ### Execution Workflow
 *       1. `cookie-parser` populates `req.cookies.refreshToken`.
 *       2. If missing, returns `401 No refresh token found. Please login again.`.
 *       3. `jwt.verify(cookieRefreshToken, process.env.REFRESH_SECRET)` decodes `{ id }`.
 *       4. Loads `User.findById(decoded.id)` and verifies `user.refreshToken === cookieRefreshToken`.
 *       5. Signs and returns a new 1-hour `accessToken` (does not rotate the refresh cookie).
 *
 *       ### cURL Example
 *       ```bash
 *       curl -b cookies.txt -X POST https://benbrook-e-com.onrender.com/api/v1/auth/refresh_token
 *       ```
 *     security:
 *       - refreshTokenCookie: []
 *     responses:
 *       "200":
 *         description: New access token issued.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/RefreshTokenResponse"
 *       "401":
 *         description: Missing cookie, expired/invalid JWT refresh token, or token mismatch with database record.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               missingCookie:
 *                 value:
 *                   success: false
 *                   message: No refresh token found. Please login again.
 *               mismatchOrMissingUser:
 *                 value:
 *                   success: false
 *                   message: Invalid refresh token. Please login again.
 *               jwtExpired:
 *                 value:
 *                   success: false
 *                   message: jwt expired
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *
 * /api/v1/auth/forget_password:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: forgetPassword
 *     summary: Request a password reset OTP email
 *     description: |
 *       Initiates the password recovery flow by generating a 6-character uppercase alphanumeric OTP, persisting it with an expiration timestamp on the user document, and sending it to the user's registered email.
 *
 *       ### Access & Rate Limiting
 *       - **Access**: Public.
 *       - **Rate Limit**: Subject to `registerRateLimiter` (**5 requests per 60 minutes** per IP) and global limiter.
 *
 *       ### Execution Workflow
 *       1. `forgetPasswordAuth` Joi schema validates `email`.
 *       2. `User.findOne({ email })` checks account existence; returns `404` if not found.
 *       3. Generates 6-character OTP, sets `user.otp` and `user.otpExpiresAt`, saves document.
 *       4. Sends `200 OK` response and dispatches the OTP email via Gmail OAuth2.
 *
 *       ### Next Step
 *       Call `POST /api/v1/auth/reset_password` with `email`, `otp`, and the new `password`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/auth/forget_password \
 *         -H "Content-Type: application/json" \
 *         -d '{"email":"amina.okafor@example.com"}'
 *       ```
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/ForgetPasswordRequest"
 *           example:
 *             email: amina.okafor@example.com
 *     responses:
 *       "200":
 *         description: Password reset OTP generated and sent.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               message: Password reset OTP sent to your email
 *               success: true
 *       "400":
 *         description: Joi validation error (missing or malformed email).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: "\"email\" must be a valid email"
 *               success: false
 *       "404":
 *         description: No user account matches the provided email.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: User not found
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 *
 * /api/v1/auth/reset_password:
 *   post:
 *     tags:
 *       - Authentication
 *     operationId: resetPassword
 *     summary: Reset user password using email OTP
 *     description: |
 *       Validates the password-reset OTP and updates the user's password hash in MongoDB, then clears `otp` and `otpExpiresAt`.
 *
 *       ### Validation & Business Rules
 *       - `resetPasswordAuth` Joi schema enforces `password` length between **6 and 30 characters**.
 *       - OTP expiration is checked before OTP value comparison (`otpExpiresAt < new Date()`).
 *       - Clears `otp` and `otpExpiresAt` upon success so the OTP cannot be reused.
 *
 *       ### Execution Workflow
 *       1. `resetPasswordAuth` Joi schema validates `email`, `otp`, and `password` (6-30 chars).
 *       2. Finds user by `email`; returns `404` if not found.
 *       3. Verifies OTP presence and expiry (`400` if expired).
 *       4. Verifies `user.otp === otp` (`400` if invalid).
 *       5. Hashes new password via `bcrypt.hash(password, 10)`, updates user, clears OTP fields, saves, and returns `200 OK`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X POST https://benbrook-e-com.onrender.com/api/v1/auth/reset_password \
 *         -H "Content-Type: application/json" \
 *         -d '{"email":"amina.okafor@example.com","otp":"Z4P8Q1","password":"NewSecurePass!99"}'
 *       ```
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: "#/components/schemas/ResetPasswordRequest"
 *           example:
 *             email: amina.okafor@example.com
 *             otp: Z4P8Q1
 *             password: NewSecurePass!99
 *     responses:
 *       "200":
 *         description: Password updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/SuccessMessageResponse"
 *             example:
 *               message: Password reset successfully
 *               success: true
 *       "400":
 *         description: Joi validation error, expired OTP, or invalid OTP.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             examples:
 *               validationError:
 *                 value:
 *                   message: "\"password\" length must be at least 6 characters long"
 *                   success: false
 *               expiredOtp:
 *                 value:
 *                   message: "OTP expired — please request a new one"
 *                   success: false
 *               invalidOtp:
 *                 value:
 *                   message: Invalid OTP
 *                   success: false
 *       "404":
 *         description: No user found for the supplied email.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/ErrorResponse"
 *             example:
 *               message: User not found
 *               success: false
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 */
