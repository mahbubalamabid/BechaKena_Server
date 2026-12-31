import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyRole.js";
import {
  getMySellerApplication,
  submitSellerApplication,
  adminGetSellerApplications,
  adminDecideSellerApplication,
} from "./controller.js";

const router = express.Router();

router.get("/me", verifyToken, getMySellerApplication);
router.post("/", verifyToken, submitSellerApplication);
router.get("/admin", verifyToken, verifyAdmin, adminGetSellerApplications);
router.patch(
  "/admin/:id/decision",
  verifyToken,
  verifyAdmin,
  adminDecideSellerApplication
);

export default router;
