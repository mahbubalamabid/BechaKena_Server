import express from "express";
import { optionalVerifyToken } from "../../middleware/verifyToken.js";
import { createRateLimiter } from "../../middleware/rateLimiter.js";
import { chatWithAssistant } from "./controller.js";

const router = express.Router();

const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  message: "Too many assistant requests. Please wait a minute before asking again.",
});

router.post("/chat", aiRateLimiter, optionalVerifyToken, chatWithAssistant);

export default router;
