import express from "express";
import { optionalVerifyToken, verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin, verifyApprovedSeller } from "../../middleware/verifyRole.js";
import {
  getFeaturedListings,
  browseListings,
  getListingById,
  getMySellerListings,
  createListing,
  updateSellerListing,
  togglePromoteListing,
  deleteSellerListing,
  adminGetListings,
  adminUpdateListingStatus,
  adminDeleteListing,
} from "./controller.js";

const router = express.Router();

router.get("/featured", getFeaturedListings);
router.get("/", browseListings);

router.get("/seller/mine", verifyToken, verifyApprovedSeller, getMySellerListings);
router.get("/admin/all", verifyToken, verifyAdmin, adminGetListings);

router.get("/:id", optionalVerifyToken, getListingById);

router.post("/", verifyToken, verifyApprovedSeller, createListing);
router.patch("/:id", verifyToken, verifyApprovedSeller, updateSellerListing);
router.patch(
  "/:id/promote",
  verifyToken,
  verifyApprovedSeller,
  togglePromoteListing
);
router.delete("/:id", verifyToken, verifyApprovedSeller, deleteSellerListing);

router.patch(
  "/admin/:id/status",
  verifyToken,
  verifyAdmin,
  adminUpdateListingStatus
);
router.delete("/admin/:id", verifyToken, verifyAdmin, adminDeleteListing);

export default router;
