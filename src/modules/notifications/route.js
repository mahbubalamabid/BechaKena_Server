import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "./controller.js";

const router = express.Router();

router.get("/", verifyToken, getMyNotifications);
router.patch("/read-all", verifyToken, markAllNotificationsRead);
router.patch("/:id/read", verifyToken, markNotificationRead);

export default router;
