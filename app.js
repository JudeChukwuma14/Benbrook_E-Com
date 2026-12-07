const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const ENV = require("./src/config/env");
const connectDB = require("./src/config/db");
const authRouter = require("./src/routes/auth.router");
const productRouter = require("./src/routes/product.router");
const cartRouter = require("./src/routes/cart.router");
const orderRouter = require("./src/routes/order.router");
const dashboardRouter = require("./src/routes/dashboard.router");
const swaggerUi = require("swagger-ui-express");
const swaggerSpec = require("./src/config/swagger");

const cookieParser = require("cookie-parser");
const app = express();
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: "Too many requests from this IP, please try again later",
});

app.use(cors());
app.use(helmet());
app.use(limiter);
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString();
    },
  }),
);
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/product", productRouter);
app.use("/api/v1/cart", cartRouter);
app.use("/api/v1/order", orderRouter);
app.use("/api/v1/dashboard", dashboardRouter);

// OpenAPI raw specification and interactive Swagger UI
app.get("/api-docs.json", (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.status(200).send(swaggerSpec);
});

app.use(
  "/api-docs",
  (req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self' http: https:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'",
    );
    next();
  },
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    explorer: true,
    customSiteTitle: "July Class E-Commerce API Documentation",
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
      docExpansion: "list",
    },
  }),
);

const startServer = async () => {
  await connectDB();
  app.listen(ENV.PORT, () => {
    console.log("Server started on port", ENV.PORT);
  });
};

startServer();
