import crypto from "node:crypto";
import Stripe from "stripe";
import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";
import { isValidObjectId, sanitizeString } from "../../utils/validators.js";
import { PUBLIC_LISTING_STATUSES } from "../listings/model.js";
import { createNotificationInDB } from "../notifications/model.js";
import {
  sendOrderConfirmationEmail,
  sendSellerNewOrderEmail,
} from "../../services/emailService.js";
import {
  findPaymentBySessionIdFromDB,
  findPendingPaymentByOrderIdFromDB,
  createPendingPaymentInDB,
  attachStripeSessionToPaymentInDB,
  getPaymentsByBuyerFromDB,
  getPaymentsBySellerFromDB,
  getAllPaymentsForAdminFromDB,
} from "./model.js";

function getStripeClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured on the server.");
  }
  return new Stripe(secretKey);
}

function getClientBaseUrl() {
  return (process.env.CLIENT_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
}

function resolveStripeProductImages(images, clientUrl) {
  if (!Array.isArray(images) || images.length === 0) return undefined;
  const raw = typeof images[0] === "string" ? images[0].trim() : "";
  if (!raw) return undefined;
  const candidate = raw.startsWith("/")
    ? `${clientUrl}${encodeURI(raw)}`
    : raw;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return [parsed.toString()];
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Synchronizes a verified Stripe Checkout Session with MongoDB Payment, Order, and Listing records.
 * Uses conditional updates to remain strictly idempotent without webhooks.
 */
async function syncVerifiedStripeSession(session, expectedUserId) {
  if (session.status !== "complete" || session.payment_status !== "paid") {
    return {
      ok: false,
      statusCode: 400,
      message: "Payment verification failed: Stripe session is not paid yet.",
      stripeStatus: session.status,
      stripePaymentStatus: session.payment_status,
    };
  }

  const sessionBuyerId =
    session.metadata?.userId || session.metadata?.buyerId || "";
  if (!sessionBuyerId || sessionBuyerId !== expectedUserId) {
    return {
      ok: false,
      statusCode: 403,
      message: "This payment session does not belong to the logged-in user.",
    };
  }

  const orderId = session.metadata?.orderId || session.client_reference_id;
  if (!orderId || !isValidObjectId(orderId)) {
    return {
      ok: false,
      statusCode: 400,
      message: "Stripe session is missing a valid order reference.",
    };
  }

  const {
    ordersCollection,
    paymentsCollection,
    listingsCollection,
    usersCollection,
  } = await getCollections();

  const order = await ordersCollection.findOne({ _id: new ObjectId(orderId) });
  if (!order) {
    return {
      ok: false,
      statusCode: 404,
      message: "Associated order was not found.",
    };
  }

  if (order.buyerId !== expectedUserId) {
    return {
      ok: false,
      statusCode: 403,
      message: "Forbidden: Order ownership mismatch.",
    };
  }

  const expectedMinorUnits = Math.round(Number(order.amount) * 100);
  const sessionCurrency = (session.currency || "").toLowerCase();
  if (
    session.amount_total !== expectedMinorUnits ||
    sessionCurrency !== "bdt"
  ) {
    return {
      ok: false,
      statusCode: 400,
      message: "Payment amount or currency mismatch detected.",
    };
  }

  let existingPayment = await findPaymentBySessionIdFromDB(session.id);
  if (!existingPayment) {
    existingPayment = await paymentsCollection.findOne({
      orderId: order._id.toString(),
    });
  }

  if (!existingPayment) {
    return {
      ok: false,
      statusCode: 404,
      message:
        "Pending payment record for this checkout session was not found.",
    };
  }

  // Idempotent return if already verified/paid
  if (
    existingPayment.status === "paid" &&
    existingPayment.payment_status === "paid"
  ) {
    return {
      ok: true,
      alreadyVerified: true,
      message: "Payment already verified.",
      payment: existingPayment,
      order,
    };
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id || session.id;

  const now = new Date();

  const updatedPayment = await paymentsCollection.findOneAndUpdate(
    { _id: existingPayment._id, status: { $ne: "paid" } },
    {
      $set: {
        stripeSessionId: session.id,
        sessionId: session.id,
        transactionId: paymentIntentId,
        payment_intent: paymentIntentId,
        paymentIntentId,
        status: "paid",
        appStatus: "Success",
        payment_status: "paid",
        stripeStatus: session.status,
        customer_email:
          session.customer_email || order.buyerEmail || "",
        userId: expectedUserId,
        payment_date: now,
        gatewayResponse: {
          id: session.id,
          status: session.status,
          payment_status: session.payment_status,
          amount_total: session.amount_total,
          currency: session.currency,
        },
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  // Concurrent request won the race; read fresh state and return safely
  if (!updatedPayment) {
    const freshPayment = await findPaymentBySessionIdFromDB(session.id);
    const freshOrder = await ordersCollection.findOne({
      _id: new ObjectId(orderId),
    });
    return {
      ok: true,
      alreadyVerified: true,
      message: "Payment verified successfully.",
      payment: freshPayment,
      order: freshOrder,
    };
  }

  const updatedOrder = await ordersCollection.findOneAndUpdate(
    { _id: new ObjectId(orderId) },
    {
      $set: {
        paymentStatus: "paid",
        status: order.status === "pending" ? "confirmed" : order.status,
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: "confirmed",
          note: "Payment verified via Stripe Checkout",
          at: now,
        },
      },
    },
    { returnDocument: "after" }
  );

  if (isValidObjectId(order.listingId)) {
    await listingsCollection.updateOne(
      { _id: new ObjectId(order.listingId) },
      { $set: { status: "sold", updatedAt: now } }
    );
  }

  const listingTitle = order.listingSnapshot?.title || "Marketplace Item";

  await Promise.all([
    createNotificationInDB({
      userId: order.buyerId,
      type: "payment_success",
      title: "Payment Verified & Order Confirmed",
      message: `Your payment of ৳${order.amount} for "${listingTitle}" succeeded.`,
      link: `/dashboard/user/orders/${orderId}`,
    }),
    createNotificationInDB({
      userId: order.sellerId,
      type: "new_order",
      title: "New Paid Order Received!",
      message: `${order.buyerName || "A buyer"} purchased "${listingTitle}" for ৳${order.amount}.`,
      link: "/dashboard/seller/sales",
    }),
  ]);

  const sellerDoc = isValidObjectId(order.sellerId)
    ? await usersCollection.findOne({ _id: new ObjectId(order.sellerId) })
    : null;

  await Promise.all([
    sendOrderConfirmationEmail({
      to: order.buyerEmail,
      buyerName: order.buyerName,
      orderId,
      listingTitle,
      amount: order.amount,
    }),
    sellerDoc?.email
      ? sendSellerNewOrderEmail({
          to: sellerDoc.email,
          sellerName: sellerDoc.name,
          orderId,
          listingTitle,
          amount: order.amount,
        })
      : Promise.resolve(),
  ]);

  return {
    ok: true,
    alreadyVerified: false,
    message: "Payment verified successfully.",
    payment: updatedPayment,
    order: updatedOrder,
  };
}

export async function createCheckoutSession(req, res) {
  try {
    const { listingId, orderId, shippingAddress, phone, note } = req.body;
    const { ordersCollection, listingsCollection } = await getCollections();

    let order = null;
    let listing = null;

    if (orderId) {
      if (!isValidObjectId(orderId)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid order ID." });
      }
      order = await ordersCollection.findOne({ _id: new ObjectId(orderId) });
      if (!order) {
        return res
          .status(404)
          .json({ success: false, message: "Order not found." });
      }
      if (order.buyerId !== req.user.id) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: You cannot pay for another user's order.",
        });
      }
      if (order.paymentStatus === "paid") {
        return res.status(409).json({
          success: false,
          message: "This order has already been paid.",
        });
      }
      if (["cancelled", "refunded"].includes(order.status)) {
        return res.status(400).json({
          success: false,
          message: "Cannot initiate payment for a cancelled or refunded order.",
        });
      }

      if (isValidObjectId(order.listingId)) {
        listing = await listingsCollection.findOne({
          _id: new ObjectId(order.listingId),
        });
      }
      if (!listing || !PUBLIC_LISTING_STATUSES.includes(listing.status)) {
        return res.status(400).json({
          success: false,
          message: "This listing is no longer available for purchase.",
        });
      }
    } else {
      if (!isValidObjectId(listingId)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid listing ID." });
      }

      const cleanAddress = sanitizeString(
        shippingAddress || req.user.address || "",
        300
      );
      const cleanPhone = sanitizeString(phone || req.user.phone || "", 30);
      const cleanNote = sanitizeString(note || "", 400);

      if (cleanAddress.length < 5) {
        return res.status(400).json({
          success: false,
          message: "Please provide a complete shipping address (min 5 chars).",
        });
      }

      listing = await listingsCollection.findOne({
        _id: new ObjectId(listingId),
      });

      if (!listing) {
        return res
          .status(404)
          .json({ success: false, message: "Listing not found." });
      }

      if (!PUBLIC_LISTING_STATUSES.includes(listing.status)) {
        return res.status(400).json({
          success: false,
          message: "This listing is not available for purchase.",
        });
      }

      if (listing.sellerId === req.user.id) {
        return res.status(403).json({
          success: false,
          message: "You cannot purchase your own listing.",
        });
      }

      // Check if this buyer already has a pending unpaid order for the same listing to avoid unnecessary duplicates
      const existingPendingOrder = await ordersCollection.findOne({
        buyerId: req.user.id,
        listingId: listing._id.toString(),
        status: "pending",
        paymentStatus: "unpaid",
      });

      if (existingPendingOrder) {
        order = existingPendingOrder;
        await ordersCollection.updateOne(
          { _id: existingPendingOrder._id },
          {
            $set: {
              amount: Number(listing.price),
              shippingAddress: cleanAddress,
              buyerPhone: cleanPhone,
              note: cleanNote,
              updatedAt: new Date(),
            },
          }
        );
        order.amount = Number(listing.price);
        order.shippingAddress = cleanAddress;
      } else {
        const now = new Date();
        const amount = Number(listing.price);
        const newOrder = {
          buyerId: req.user.id,
          buyerName: req.user.name || "",
          buyerEmail: req.user.email,
          buyerPhone: cleanPhone,
          sellerId: listing.sellerId,
          sellerName: listing.sellerName || "",
          sellerBusinessName:
            listing.sellerBusinessName || listing.sellerName || "",
          listingId: listing._id.toString(),
          listingSnapshot: {
            title: listing.title,
            image: Array.isArray(listing.images) ? listing.images[0] || "" : "",
            price: amount,
            condition: listing.condition,
            location: listing.location,
            categoryName: listing.categoryName || "",
          },
          amount,
          currency: "BDT",
          status: "pending",
          paymentStatus: "unpaid",
          shippingAddress: cleanAddress,
          note: cleanNote,
          statusHistory: [
            {
              status: "pending",
              note: "Order created; awaiting Stripe checkout",
              at: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };

        const insertResult = await ordersCollection.insertOne(newOrder);
        order = { ...newOrder, _id: insertResult.insertedId };
      }
    }

    const dbAmount = Number(listing.price);
    if (!Number.isFinite(dbAmount) || dbAmount < 60) {
      return res.status(400).json({
        success: false,
        message: "Item price must be at least ৳60 BDT for Stripe Checkout.",
      });
    }

    const stripe = getStripeClient();
    const clientUrl = getClientBaseUrl();
    const orderIdStr = order._id.toString();
    const productImages = resolveStripeProductImages(listing.images, clientUrl);

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: req.user.email,
      client_reference_id: orderIdStr,
      line_items: [
        {
          price_data: {
            currency: "bdt",
            unit_amount: Math.round(dbAmount * 100),
            product_data: {
              name: listing.title,
              description: `${listing.condition} • ${listing.location} — BechaKena.com`,
              ...(productImages ? { images: productImages } : {}),
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        userId: req.user.id,
        buyerId: req.user.id,
        orderId: orderIdStr,
        listingId: order.listingId,
        sellerId: order.sellerId,
        buyerEmail: req.user.email,
        productTitle: listing.title.slice(0, 200),
        amount: String(dbAmount),
        currency: "BDT",
      },
      success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/payment/cancel?order_id=${encodeURIComponent(orderIdStr)}`,
    });

    const existingPayment = await findPendingPaymentByOrderIdFromDB(orderIdStr);
    if (!existingPayment) {
      const now = new Date();
      await createPendingPaymentInDB({
        orderId: orderIdStr,
        buyerId: req.user.id,
        userId: req.user.id,
        sellerId: order.sellerId,
        listingId: order.listingId,
        buyerName: req.user.name || "",
        buyerEmail: req.user.email,
        sellerName: order.sellerBusinessName || order.sellerName || "",
        listingTitle: listing.title,
        transactionId: `PENDING_${crypto.randomUUID()}`,
        stripeSessionId: session.id,
        sessionId: session.id,
        amount: dbAmount,
        currency: "BDT",
        method: "stripe",
        status: "pending",
        appStatus: "Pending",
        payment_status: "unpaid",
        gatewayResponse: null,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      await attachStripeSessionToPaymentInDB(
        existingPayment._id.toString(),
        session.id
      );
    }

    return res.status(200).json({
      success: true,
      url: session.url,
      sessionId: session.id,
      orderId: orderIdStr,
    });
  } catch (error) {
    console.error("Error creating Stripe Checkout session:", error.message);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to initiate Stripe checkout.",
    });
  }
}

export async function verifyCheckoutSession(req, res) {
  try {
    const sessionId =
      typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";

    if (!sessionId) {
      return res.status(400).json({
        success: false,
        message: "Session ID is required.",
      });
    }

    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    const syncResult = await syncVerifiedStripeSession(session, req.user.id);
    if (!syncResult.ok) {
      return res.status(syncResult.statusCode || 400).json({
        success: false,
        message: syncResult.message,
        stripeStatus: syncResult.stripeStatus,
        stripePaymentStatus: syncResult.stripePaymentStatus,
      });
    }

    return res.status(200).json({
      success: true,
      alreadyVerified: syncResult.alreadyVerified,
      message: syncResult.message,
      payment: syncResult.payment,
      order: syncResult.order,
    });
  } catch (error) {
    console.error("Error verifying Stripe checkout session:", error.message);
    return res.status(500).json({
      success: false,
      message: "Could not verify payment session with Stripe. Please retry.",
    });
  }
}

export async function getPaymentStatusForOrder(req, res) {
  try {
    const { orderId } = req.params;
    if (!isValidObjectId(orderId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    const { ordersCollection, paymentsCollection } = await getCollections();
    const order = await ordersCollection.findOne({ _id: new ObjectId(orderId) });
    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    const isAllowed =
      order.buyerId === req.user.id ||
      order.sellerId === req.user.id ||
      req.user.role === "admin";
    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You cannot access this payment status.",
      });
    }

    const payment = await paymentsCollection.findOne(
      { orderId },
      { sort: { createdAt: -1 } }
    );

    // If still pending and buyer has a stripeSessionId, proactively synchronize with Stripe
    if (
      payment &&
      payment.status === "pending" &&
      payment.stripeSessionId &&
      order.buyerId === req.user.id &&
      process.env.STRIPE_SECRET_KEY
    ) {
      try {
        const stripe = getStripeClient();
        const session = await stripe.checkout.sessions.retrieve(
          payment.stripeSessionId
        );
        if (session.status === "complete" && session.payment_status === "paid") {
          const synced = await syncVerifiedStripeSession(session, req.user.id);
          if (synced.ok) {
            return res.status(200).json({
              success: true,
              order: synced.order,
              payment: synced.payment,
            });
          }
        }
      } catch (syncErr) {
        console.warn("Pending payment sync check skipped:", syncErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      order,
      payment,
    });
  } catch (error) {
    console.error("Error fetching payment status:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to check payment status." });
  }
}

export async function getMyPayments(req, res) {
  try {
    const payments = await getPaymentsByBuyerFromDB(req.user.id);
    return res.status(200).json(payments);
  } catch (error) {
    console.error("Error loading buyer payments:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load payment history." });
  }
}

export async function getSellerPaymentSales(req, res) {
  try {
    const payments = await getPaymentsBySellerFromDB(req.user.id);
    return res.status(200).json(payments);
  } catch (error) {
    console.error("Error loading seller payment sales:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load seller payments." });
  }
}

export async function adminGetAllPayments(req, res) {
  try {
    const payments = await getAllPaymentsForAdminFromDB();
    return res.status(200).json(payments);
  } catch (error) {
    console.error("Error loading admin transactions:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load transactions." });
  }
}
