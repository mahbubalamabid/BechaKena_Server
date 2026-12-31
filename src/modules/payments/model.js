import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";

export async function findPaymentBySessionIdFromDB(sessionId) {
  const { paymentsCollection } = await getCollections();
  return paymentsCollection.findOne({
    $or: [{ stripeSessionId: sessionId }, { sessionId }],
  });
}

export async function findPendingPaymentByOrderIdFromDB(orderId) {
  const { paymentsCollection } = await getCollections();
  return paymentsCollection.findOne({
    orderId: String(orderId),
    status: "pending",
  });
}

export async function createPendingPaymentInDB(doc) {
  const { paymentsCollection } = await getCollections();
  const result = await paymentsCollection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function attachStripeSessionToPaymentInDB(paymentId, sessionId) {
  const { paymentsCollection } = await getCollections();
  return paymentsCollection.updateOne(
    { _id: new ObjectId(paymentId) },
    {
      $set: {
        stripeSessionId: sessionId,
        sessionId,
        updatedAt: new Date(),
      },
    }
  );
}

export async function getPaymentsByBuyerFromDB(buyerId) {
  const { paymentsCollection } = await getCollections();
  return paymentsCollection
    .find({ buyerId: String(buyerId) })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function getPaymentsBySellerFromDB(sellerId) {
  const { paymentsCollection } = await getCollections();
  return paymentsCollection
    .find({ sellerId: String(sellerId) })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function getAllPaymentsForAdminFromDB() {
  const { paymentsCollection } = await getCollections();
  return paymentsCollection.find({}).sort({ createdAt: -1 }).toArray();
}
