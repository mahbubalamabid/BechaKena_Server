import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  verifyAdmin,
  verifyApprovedSeller,
  verifyBuyer,
} from "../../middleware/verifyRole.js";
import {
  createCheckoutSession,
  verifyCheckoutSession,
  getPaymentStatusForOrder,
  getMyPayments,
  getSellerPaymentSales,
  adminGetAllPayments,
} from "./controller.js";

const router = express.Router();

router.post(
  "/create-checkout-session",
  verifyToken,
  verifyBuyer,
  createCheckoutSession
);
router.post("/checkout-verify", verifyToken, verifyBuyer, verifyCheckoutSession);
router.get("/status/:orderId", verifyToken, getPaymentStatusForOrder);
router.get("/my-payments", verifyToken, verifyBuyer, getMyPayments);
router.get(
  "/seller-sales",
  verifyToken,
  verifyApprovedSeller,
  getSellerPaymentSales
);
router.get("/admin", verifyToken, verifyAdmin, adminGetAllPayments);

export default router;
