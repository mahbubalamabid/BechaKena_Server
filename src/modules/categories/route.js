import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyRole.js";
import {
  getPublicCategories,
  adminGetCategories,
  adminCreateCategory,
  adminUpdateCategory,
  adminDeleteCategory,
} from "./controller.js";

const router = express.Router();

router.get("/", getPublicCategories);
router.get("/admin", verifyToken, verifyAdmin, adminGetCategories);
router.post("/admin", verifyToken, verifyAdmin, adminCreateCategory);
router.patch("/admin/:id", verifyToken, verifyAdmin, adminUpdateCategory);
router.delete("/admin/:id", verifyToken, verifyAdmin, adminDeleteCategory);

export default router;
