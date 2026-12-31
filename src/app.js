import express from "express";
import cors from "cors";
import { databaseMiddleware } from "./middleware/databaseMiddleware.js";
import { verifyToken } from "./middleware/verifyToken.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

import userRoutes from "./modules/users/route.js";
import categoryRoutes from "./modules/categories/route.js";
import listingRoutes from "./modules/listings/route.js";
import orderRoutes from "./modules/orders/route.js";
import paymentRoutes from "./modules/payments/route.js";
import reviewRoutes from "./modules/reviews/route.js";
import sellerApplicationRoutes from "./modules/sellerApplications/route.js";
import wishlistRoutes from "./modules/wishlist/route.js";
import notificationRoutes from "./modules/notifications/route.js";
import messageRoutes from "./modules/messages/route.js";
import dashboardRoutes from "./modules/dashboard/route.js";
import uploadRoutes from "./modules/upload/route.js";
import aiAssistantRoutes from "./modules/aiAssistant/route.js";

const app = express();

const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);

const allowedOrigins = Array.from(
  new Set([
    clientUrl,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ])
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        /\.vercel\.app$/.test(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "2mb" }));

app.get("/", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "BechaKena.com Express Modular API Server",
  });
});

app.get("/api/health", async (req, res) => {
  res.status(200).json({
    ok: true,
    status: "healthy",
    service: "BechaKena.com API",
    timestamp: new Date().toISOString(),
  });
});

app.use(databaseMiddleware);

app.get("/api/auth-check", verifyToken, (req, res) => {
  res.status(200).json({
    ok: true,
    user: req.user,
  });
});

app.use("/api/upload", uploadRoutes);
app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/seller-applications", sellerApplicationRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/ai", aiAssistantRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
