import Stripe from "stripe";
import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";
import { isValidObjectId, sanitizeString } from "../../utils/validators.js";
import { createNotificationInDB } from "../notifications/model.js";
import {
  findOrderByIdFromDB,
  getOrdersByBuyerFromDB,
  getOrdersBySellerFromDB,
  getOrderDetailsPopulatedFromDB,
  getAdminOrdersFromDB,
} from "./model.js";

export async function getMyOrders(req, res) {
  try {
    const orders = await getOrdersByBuyerFromDB(req.user.id);
    return res.status(200).json(orders);
  } catch (error) {
    console.error("Error loading buyer orders:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load your orders." });
  }
}

export async function getOrderDetails(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    const details = await getOrderDetailsPopulatedFromDB(id);
    if (!details) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    const { order } = details;
    const isBuyer = order.buyerId === req.user.id;
    const isSeller = order.sellerId === req.user.id;
    const isAdmin = req.user.role === "admin";

    if (!isBuyer && !isSeller && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You cannot access another user's order.",
      });
    }

    return res.status(200).json(details);
  } catch (error) {
    console.error("Error loading order details:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load order details." });
  }
}

export async function cancelMyOrder(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    const existing = await findOrderByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    if (existing.buyerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only cancel your own orders.",
      });
    }

    if (existing.paymentStatus === "paid") {
      return res.status(400).json({
        success: false,
        message:
          "Paid orders cannot be self-cancelled. Please request a refund.",
      });
    }

    if (existing.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel an order that is ${existing.status}.`,
      });
    }

    const now = new Date();
    const { ordersCollection, paymentsCollection } = await getCollections();

    await ordersCollection.updateOne(
      { _id: new ObjectId(id), buyerId: req.user.id, status: "pending" },
      {
        $set: { status: "cancelled", updatedAt: now },
        $push: {
          statusHistory: {
            status: "cancelled",
            note: "Order cancelled by buyer before payment",
            at: now,
          },
        },
      }
    );

    await paymentsCollection.updateMany(
      { orderId: id, status: "pending" },
      { $set: { status: "failed", updatedAt: now } }
    );

    return res.status(200).json({
      success: true,
      message: "Order cancelled successfully.",
      status: "cancelled",
    });
  } catch (error) {
    console.error("Error cancelling order:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to cancel order." });
  }
}

export async function markOrderDeliveredByBuyer(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    const existing = await findOrderByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    if (existing.buyerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only confirm delivery for your own orders.",
      });
    }

    if (existing.status !== "shipped") {
      return res.status(400).json({
        success: false,
        message:
          "Only orders marked as shipped by the seller can be marked as delivered.",
      });
    }

    const now = new Date();
    const { ordersCollection } = await getCollections();

    await ordersCollection.updateOne(
      { _id: new ObjectId(id), buyerId: req.user.id, status: "shipped" },
      {
        $set: { status: "delivered", updatedAt: now },
        $push: {
          statusHistory: {
            status: "delivered",
            note: "Confirmed delivered by buyer",
            at: now,
          },
        },
      }
    );

    await createNotificationInDB({
      userId: existing.sellerId,
      type: "order_delivered",
      title: "Order Delivered",
      message: `Buyer confirmed delivery for "${existing.listingSnapshot?.title || "listing"}".`,
      link: "/dashboard/seller/sales",
    });

    return res.status(200).json({
      success: true,
      message: "Order marked as delivered! You can now leave a review.",
      status: "delivered",
    });
  } catch (error) {
    console.error("Error marking order delivered:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update order status." });
  }
}

export async function getSellerSales(req, res) {
  try {
    const orders = await getOrdersBySellerFromDB(req.user.id);
    return res.status(200).json(orders);
  } catch (error) {
    console.error("Error loading seller sales:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load sales orders." });
  }
}

export async function updateOrderStatusBySeller(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    const nextStatus =
      typeof req.body.status === "string" ? req.body.status.trim() : "";

    if (!["shipped", "delivered"].includes(nextStatus)) {
      return res.status(400).json({
        success: false,
        message: "Sellers can update order status to shipped or delivered.",
      });
    }

    const existing = await findOrderByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    if (existing.sellerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only manage orders for your own listings.",
      });
    }

    if (existing.paymentStatus !== "paid") {
      return res.status(400).json({
        success: false,
        message: "Cannot ship an order until payment is verified.",
      });
    }

    // Strict valid order status transitions
    if (nextStatus === "shipped" && existing.status !== "confirmed") {
      return res.status(400).json({
        success: false,
        message: `Order must be confirmed before shipping (current: ${existing.status}).`,
      });
    }
    if (
      nextStatus === "delivered" &&
      !["confirmed", "shipped"].includes(existing.status)
    ) {
      return res.status(400).json({
        success: false,
        message: `Order cannot transition from ${existing.status} to delivered.`,
      });
    }

    const now = new Date();
    const { ordersCollection } = await getCollections();
    await ordersCollection.updateOne(
      { _id: new ObjectId(id), sellerId: req.user.id },
      {
        $set: { status: nextStatus, updatedAt: now },
        $push: {
          statusHistory: {
            status: nextStatus,
            note:
              nextStatus === "shipped"
                ? "Item shipped by seller"
                : "Marked delivered by seller",
            at: now,
          },
        },
      }
    );

    await createNotificationInDB({
      userId: existing.buyerId,
      type: `order_${nextStatus}`,
      title: nextStatus === "shipped" ? "Order Shipped!" : "Order Delivered!",
      message:
        nextStatus === "shipped"
          ? `Your order for "${existing.listingSnapshot?.title || "item"}" has been shipped.`
          : `Your order for "${existing.listingSnapshot?.title || "item"}" has been delivered.`,
      link: `/dashboard/user/orders/${id}`,
    });

    return res.status(200).json({
      success: true,
      message: `Order marked as ${nextStatus}.`,
      status: nextStatus,
    });
  } catch (error) {
    console.error("Error updating order status by seller:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update order status." });
  }
}

export async function requestOrderRefundByBuyer(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    const reason = sanitizeString(req.body.reason, 400);
    const existing = await findOrderByIdFromDB(id);

    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    if (existing.buyerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only request a refund for your own order.",
      });
    }

    if (
      existing.paymentStatus !== "paid" ||
      ["cancelled", "refunded"].includes(existing.status)
    ) {
      return res.status(400).json({
        success: false,
        message: "This order is not eligible for a refund request.",
      });
    }

    const { ordersCollection } = await getCollections();
    await ordersCollection.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          refundRequested: true,
          refundReason: reason || "Requested by buyer",
          updatedAt: new Date(),
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: "Refund request submitted for admin review.",
    });
  } catch (error) {
    console.error("Error requesting refund:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to submit refund request." });
  }
}

export async function adminGetOrders(req, res) {
  try {
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const paymentStatus =
      typeof req.query.paymentStatus === "string"
        ? req.query.paymentStatus.trim()
        : "";
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const dateFrom =
      typeof req.query.dateFrom === "string" ? req.query.dateFrom.trim() : "";
    const dateTo =
      typeof req.query.dateTo === "string" ? req.query.dateTo.trim() : "";

    const orders = await getAdminOrdersFromDB({
      status,
      paymentStatus,
      search,
      dateFrom,
      dateTo,
    });

    return res.status(200).json(orders);
  } catch (error) {
    console.error("Error loading admin orders:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load orders." });
  }
}

export async function adminRefundOrder(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    const existing = await findOrderByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    if (existing.paymentStatus !== "paid" || existing.status === "refunded") {
      return res.status(400).json({
        success: false,
        message: "Only paid, non-refunded orders can be refunded.",
      });
    }

    const { ordersCollection, paymentsCollection, listingsCollection } =
      await getCollections();

    const payment = await paymentsCollection.findOne({
      orderId: id,
      status: "paid",
    });

    if (payment?.paymentIntentId && process.env.STRIPE_SECRET_KEY) {
      try {
        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
        await stripe.refunds.create({
          payment_intent: payment.paymentIntentId,
        });
      } catch (stripeErr) {
        console.warn("Stripe refund API warning:", stripeErr.message);
      }
    }

    const now = new Date();
    await ordersCollection.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          status: "refunded",
          paymentStatus: "refunded",
          refundRequested: false,
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: "refunded",
            note: "Order refunded by administrator",
            at: now,
          },
        },
      }
    );

    if (payment) {
      await paymentsCollection.updateOne(
        { _id: payment._id },
        { $set: { status: "refunded", updatedAt: now } }
      );
    }

    if (isValidObjectId(existing.listingId)) {
      await listingsCollection.updateOne(
        { _id: new ObjectId(existing.listingId), status: "sold" },
        { $set: { status: "approved", updatedAt: now } }
      );
    }

    await createNotificationInDB({
      userId: existing.buyerId,
      type: "order_refunded",
      title: "Order Refunded",
      message: `Your order #${id.slice(-6).toUpperCase()} has been refunded.`,
      link: `/dashboard/user/orders/${id}`,
    });

    return res.status(200).json({
      success: true,
      message: "Order refunded successfully.",
    });
  } catch (error) {
    console.error("Error refunding order:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to process refund." });
  }
}
