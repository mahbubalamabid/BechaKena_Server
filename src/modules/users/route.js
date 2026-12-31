import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyRole.js";
import {
  getMe,
  updateMe,
  adminGetUsers,
  adminGetUserDetails,
  adminToggleBanUser,
  adminPromoteToSeller,
  adminUpdateSellerStatus,
} from "./controller.js";

const router = express.Router();

router.get("/me", verifyToken, getMe);
router.patch("/me", verifyToken, updateMe);

router.get("/admin", verifyToken, verifyAdmin, adminGetUsers);
router.get("/admin/:id", verifyToken, verifyAdmin, adminGetUserDetails);
router.patch("/admin/:id/ban", verifyToken, verifyAdmin, adminToggleBanUser);
router.patch(
  "/admin/:id/promote",
  verifyToken,
  verifyAdmin,
  adminPromoteToSeller
);
router.patch(
  "/admin/:id/seller-status",
  verifyToken,
  verifyAdmin,
  adminUpdateSellerStatus
);

export default router;
