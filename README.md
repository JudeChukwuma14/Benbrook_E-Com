# July Class E-Commerce Backend API

A Node.js / Express 5 e-commerce REST API backed by MongoDB (Mongoose), JWT authentication with HTTP-only refresh cookies, Gmail OAuth2 OTP email delivery, Cloudinary media management, and Paystack payment processing.

---

## Tech Stack

- **Runtime & Framework**: Node.js, Express `^5.2.1`
- **Database**: MongoDB via Mongoose `^9.7.3`
- **Authentication**: `jsonwebtoken`, `bcrypt`, `cookie-parser`
- **Validation**: `joi`
- **File Uploads & Storage**: `multer` (in-memory) + `cloudinary`
- **Email & OTP**: `nodemailer` + `googleapis` (Gmail OAuth2), `ejs`, `otp-generator`
- **Payments**: Paystack REST API (`initialize`, `verify`, webhook)
- **Security & Rate Limiting**: `helmet`, `cors`, `express-rate-limit`
- **API Documentation**: OpenAPI `3.0.3` via `swagger-jsdoc` & `swagger-ui-express`

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in the project root with the following required variables (do **not** commit `.env` to version control):

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port the Express server listens on |
| `MONGO_DB_URL` | MongoDB connection URI |
| `JWT_SECRET` | Secret key used to sign 1-hour JWT access tokens |
| `REFRESH_SECRET` | Secret key used to sign 30-day JWT refresh tokens |
| `OTP_EXPIRY_MINUTES` | OTP validity window in minutes |
| `GOOGLE_CLIENT_ID` | Google OAuth2 client ID for Gmail transport |
| `GOOGLE_CLIENT_SECRET` | Google OAuth2 client secret |
| `GOOGLE_REFRESH_TOKEN` | Google OAuth2 refresh token |
| `GOOGLE_REDIRECT_URL` | Google OAuth2 redirect URL |
| `GOOGLE_MAIL_HOST` | Sender Gmail address for OTP emails |
| `CLOUDINARY_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `PAYSTACK_PUBLIC_KEY` | Paystack public key |
| `PAYSTACK_SECRET_KEY` | Paystack secret key for transaction API & HMAC verification |
| `PRODUCTION_URL` | *(Optional)* Deployed HTTPS base URL included in Swagger `servers` when set |
| `NODE_ENV` | *(Optional)* Set to `production` to enable `Secure` flag on `refreshToken` cookie |

### 3. Run the Server

```bash
# Development (with nodemon)
npm run dev

# Production
npm start
```

---

## API Documentation (Swagger / OpenAPI 3.0.3)

### Accessing the Documentation

- **Production Swagger UI**: `https://benbrook-e-com.onrender.com/api-docs`
- **Production OpenAPI JSON Specification**: `https://benbrook-e-com.onrender.com/api-docs.json`
- **Local Development**: `http://localhost:<PORT>/api-docs` and `http://localhost:<PORT>/api-docs.json` (select the `/` *Current Server* option in the Swagger UI Servers dropdown when testing locally)

### Authenticating in Swagger UI

1. Call **`POST /api/v1/auth/login`** from Swagger UI (or cURL) with a verified user or admin account.
2. Copy the `accessToken` string from the JSON response.
3. Click the **Authorize** button at the top of `/api-docs`:
   - For protected/admin routes, enter `<accessToken>` under **`bearerAuth`** (Swagger UI prepends `Bearer ` automatically).
   - For cart and customer order routes, enter a client-generated session identifier (e.g. a UUID) under **`sessionIdHeader`** (`x-session-id`).

### Architecture of the Swagger Documentation

Documentation is cleanly separated from controllers, models, and routes:

```text
src/
├── config/
│   └── swagger.js             # swagger-jsdoc configuration, servers, tags, global info
└── docs/
    ├── components.js          # Reusable schemas, parameters, responses, securitySchemes
    └── paths/
        ├── auth.docs.js       # /api/v1/auth/* (8 endpoints)
        ├── product.docs.js    # /api/v1/product/* (5 endpoints)
        ├── cart.docs.js       # /api/v1/cart/* (6 endpoints)
        ├── order.docs.js      # /api/v1/order/* (8 endpoints)
        └── dashboard.docs.js  # /api/v1/dashboard/* (1 endpoint)
```

### Maintaining & Updating the Documentation

Whenever you add, modify, or remove an API endpoint, schema, or validation rule:

1. **Update Schemas/Parameters**: Edit [components.js](src/docs/components.js) to reflect any changes in Mongoose models (`src/models/*.js`), Joi schemas (`src/middlewares/joiValidations.js`), or response payloads.
2. **Update Endpoint Specs**: Edit the matching module file in `src/docs/paths/*.docs.js` (or add a new `*.docs.js` file in `src/docs/paths/`, which `src/config/swagger.js` automatically loads via `apis: [path.join(__dirname, "../docs/paths/*.js")]`).
3. **Keep `operationId` Unique**: Ensure every documented operation defines a unique `operationId`.
4. **Validate the Spec**: Run the OpenAPI parser check to verify syntax, schema structure, and `$ref` resolution:

```bash
node -e 'const SwaggerParser = require("@apidevtools/swagger-parser"); const spec = require("./src/config/swagger"); SwaggerParser.validate(spec).then(api => console.log("Valid OpenAPI:", api.info.title, Object.keys(api.paths).length, "paths")).catch(err => { console.error(err); process.exit(1); });'
```

---

## Supplementary Architecture & Workflow Documentation

See [docs/API_ARCHITECTURE_AND_WORKFLOWS.md](docs/API_ARCHITECTURE_AND_WORKFLOWS.md) for:
- End-to-end API workflow sequence diagrams (Auth, Cart, Checkout, Paystack Payment, Admin Fulfillment)
- Security & RBAC architecture analysis
- Handled vs unhandled error edge cases
- Endpoint coverage matrix & identified backend improvement recommendations
