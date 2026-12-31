import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  verifyAdmin,
  verifyApprovedSeller,
  verifyBuyer,
} from "../../middleware/verifyRole.js";
import {
  getMyOrders,
  getOrderDetails,
  cancelMyOrder,
  markOrderDeliveredByBuyer,
  requestOrderRefundByBuyer,
  getSellerSales,
  updateOrderStatusBySeller,
  adminGetOrders,
  adminRefundOrder,
} from "./controller.js";

const router = express.Router();

router.get("/my-orders", verifyToken, verifyBuyer, getMyOrders);
router.get("/seller", verifyToken, verifyApprovedSeller, getSellerSales);
router.get("/admin", verifyToken, verifyAdmin, adminGetOrders);

router.get("/:id", verifyToken, getOrderDetails);
router.patch("/:id/cancel", verifyToken, verifyBuyer, cancelMyOrder);
router.patch("/:id/deliver", verifyToken, verifyBuyer, markOrderDeliveredByBuyer);
router.patch(
  "/:id/refund-request",
  verifyToken,
  verifyBuyer,
  requestOrderRefundByBuyer
);
router.patch(
  "/:id/status",
  verifyToken,
  verifyApprovedSeller,
  updateOrderStatusBySeller
);
router.patch("/admin/:id/refund", verifyToken, verifyAdmin, adminRefundOrder);

export default router;
