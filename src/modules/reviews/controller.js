import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";
import { isValidObjectId, sanitizeString } from "../../utils/validators.js";
import {
  createReviewInDB,
  findReviewByOrderIdFromDB,
  getReviewsByBuyerFromDB,
  getPublicTestimonialsFromDB,
  getAllReviewsForAdminFromDB,
  deleteReviewByIdInDB,
} from "./model.js";

export async function createReview(req, res) {
  try {
    const orderId =
      typeof req.body.orderId === "string" ? req.body.orderId.trim() : "";
    const rating = Number(req.body.rating);
    const comment = sanitizeString(req.body.comment, 1000);

    if (!isValidObjectId(orderId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: "Rating must be a whole number between 1 and 5.",
      });
    }

    if (comment.length < 5) {
      return res.status(400).json({
        success: false,
        message: "Please write a review comment (at least 5 characters).",
      });
    }

    const { ordersCollection } = await getCollections();
    const order = await ordersCollection.findOne({
      _id: new ObjectId(orderId),
    });

    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    if (order.buyerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only review orders you placed.",
      });
    }

    if (order.status !== "delivered") {
      return res.status(400).json({
        success: false,
        message: "You can only leave a review after the order is delivered.",
      });
    }

    const existingReview = await findReviewByOrderIdFromDB(orderId);
    if (existingReview) {
      return res.status(409).json({
        success: false,
        message: "You have already submitted a review for this order.",
      });
    }

    const review = await createReviewInDB({
      orderId,
      reviewerId: req.user.id,
      reviewerName: req.user.name || "Verified Buyer",
      reviewerImage: req.user.profileImage || "",
      sellerId: order.sellerId,
      sellerName: order.sellerBusinessName || order.sellerName || "",
      listingId: order.listingId,
      listingTitleSnapshot: order.listingSnapshot?.title || "",
      rating,
      comment,
    });

    return res.status(201).json({
      success: true,
      message: "Thank you for your review!",
      review,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A review already exists for this order.",
      });
    }
    console.error("Error submitting review:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to submit review." });
  }
}

export async function getMyReviews(req, res) {
  try {
    const reviews = await getReviewsByBuyerFromDB(req.user.id);
    return res.status(200).json(reviews);
  } catch (error) {
    console.error("Error loading buyer reviews:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load your reviews." });
  }
}

export async function getPublicTestimonials(req, res) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 6, 1), 12);
    const reviews = await getPublicTestimonialsFromDB(limit);
    return res.status(200).json(reviews);
  } catch (error) {
    console.error("Error loading testimonials:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load testimonials." });
  }
}

export async function adminGetReviews(req, res) {
  try {
    const reviews = await getAllReviewsForAdminFromDB();
    return res.status(200).json(reviews);
  } catch (error) {
    console.error("Error loading admin reviews:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load reviews." });
  }
}

export async function adminDeleteReview(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid review ID." });
    }

    const result = await deleteReviewByIdInDB(id);
    if (result.deletedCount === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Review not found." });
    }

    return res.status(200).json({
      success: true,
      message: "Review removed successfully.",
    });
  } catch (error) {
    console.error("Error deleting review:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to delete review." });
  }
}
