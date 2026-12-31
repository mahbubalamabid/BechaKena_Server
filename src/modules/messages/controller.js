import { isValidObjectId, sanitizeString } from "../../utils/validators.js";
import { findListingByIdFromDB } from "../listings/model.js";
import { createNotificationInDB } from "../notifications/model.js";
import {
  buildConversationId,
  getConversationsForUserFromDB,
  getMessagesInConversationFromDB,
  createMessageInDB,
} from "./model.js";

export async function getMyConversations(req, res) {
  try {
    const conversations = await getConversationsForUserFromDB(req.user.id);
    return res.status(200).json(conversations);
  } catch (error) {
    console.error("Error loading conversations:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load conversations." });
  }
}

export async function getConversationMessages(req, res) {
  try {
    const { conversationId } = req.params;
    const parts = typeof conversationId === "string" ? conversationId.split("_") : [];
    if (parts.length !== 3) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid conversation ID." });
    }

    const [, buyerId, sellerId] = parts;
    if (req.user.id !== buyerId && req.user.id !== sellerId) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You are not part of this conversation.",
      });
    }

    const messages = await getMessagesInConversationFromDB(conversationId);
    return res.status(200).json(messages);
  } catch (error) {
    console.error("Error loading messages:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load messages." });
  }
}

export async function sendMessage(req, res) {
  try {
    const listingId =
      typeof req.body.listingId === "string" ? req.body.listingId.trim() : "";
    const receiverBuyerId =
      typeof req.body.buyerId === "string" ? req.body.buyerId.trim() : "";
    const text = sanitizeString(req.body.text, 1000);

    if (!isValidObjectId(listingId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    if (!text) {
      return res
        .status(400)
        .json({ success: false, message: "Message text cannot be empty." });
    }

    const listing = await findListingByIdFromDB(listingId);
    if (!listing) {
      return res
        .status(404)
        .json({ success: false, message: "Listing not found." });
    }

    const sellerId = listing.sellerId;
    const isSellerSending = req.user.id === sellerId;
    const buyerId = isSellerSending ? receiverBuyerId : req.user.id;

    if (!buyerId || !isValidObjectId(buyerId)) {
      return res
        .status(400)
        .json({ success: false, message: "Valid buyer participant is required." });
    }

    if (buyerId === sellerId) {
      return res.status(400).json({
        success: false,
        message: "You cannot start a chat with yourself on your own listing.",
      });
    }

    const conversationId = buildConversationId(listingId, buyerId, sellerId);
    const saved = await createMessageInDB({
      conversationId,
      listingId,
      listingTitle: listing.title,
      listingImage: Array.isArray(listing.images) ? listing.images[0] || "" : "",
      buyerId,
      buyerName: isSellerSending ? req.body.buyerName || "Buyer" : req.user.name,
      sellerId,
      sellerName: listing.sellerBusinessName || listing.sellerName || "Seller",
      senderId: req.user.id,
      senderName: req.user.name,
      text,
    });

    const recipientId = isSellerSending ? buyerId : sellerId;
    await createNotificationInDB({
      userId: recipientId,
      type: "new_message",
      title: `New message on "${listing.title}"`,
      message: `${req.user.name}: ${text.slice(0, 80)}`,
      link:
        recipientId === sellerId
          ? "/dashboard/seller/messages"
          : "/dashboard/user/messages",
    });

    return res.status(201).json({
      success: true,
      message: saved,
    });
  } catch (error) {
    console.error("Error sending message:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to send message." });
  }
}
