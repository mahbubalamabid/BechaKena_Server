import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  getMyWishlist,
  addToWishlist,
  removeFromWishlist,
} from "./controller.js";

const router = express.Router();

router.get("/", verifyToken, getMyWishlist);
router.post("/:listingId", verifyToken, addToWishlist);
router.delete("/:listingId", verifyToken, removeFromWishlist);

export default router;
