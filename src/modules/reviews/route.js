import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyRole.js";
import {
  createReview,
  getMyReviews,
  getPublicTestimonials,
  adminGetReviews,
  adminDeleteReview,
} from "./controller.js";

const router = express.Router();

router.get("/testimonials", getPublicTestimonials);
router.get("/my-reviews", verifyToken, getMyReviews);
router.post("/", verifyToken, createReview);

router.get("/admin", verifyToken, verifyAdmin, adminGetReviews);
router.delete("/admin/:id", verifyToken, verifyAdmin, adminDeleteReview);

export default router;
