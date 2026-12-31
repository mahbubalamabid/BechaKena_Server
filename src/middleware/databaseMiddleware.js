import { connectDB } from "../config/db.js";

export async function databaseMiddleware(req, res, next) {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error("MongoDB connection error:", error.message);
    res.status(500).json({
      success: false,
      message: "Database connection failed.",
    });
  }
}
