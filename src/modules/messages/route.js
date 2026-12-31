import express from "express";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  getMyConversations,
  getConversationMessages,
  sendMessage,
} from "./controller.js";

const router = express.Router();

router.get("/conversations", verifyToken, getMyConversations);
router.get("/conversation/:conversationId", verifyToken, getConversationMessages);
router.post("/", verifyToken, sendMessage);

export default router;
