import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  verifyAdmin,
  verifyApprovedSeller,
  verifyBuyer,
} from "../../middleware/verifyRole.js";
import {
  getAdminAnalytics,
  getSellerAnalytics,
  getBuyerAnalytics,
} from "./controller.js";

const router = express.Router();

router.get("/admin", verifyToken, verifyAdmin, getAdminAnalytics);
router.get("/seller", verifyToken, verifyApprovedSeller, getSellerAnalytics);
router.get("/buyer", verifyToken, verifyBuyer, getBuyerAnalytics);

export default router;
