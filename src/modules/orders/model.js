import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";
import { escapeRegex } from "../../utils/validators.js";

export async function getOrdersByBuyerFromDB(buyerId) {
  const { ordersCollection } = await getCollections();
  return ordersCollection
    .find({ buyerId: String(buyerId) })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function getOrdersBySellerFromDB(sellerId) {
  const { ordersCollection } = await getCollections();
  return ordersCollection
    .find({ sellerId: String(sellerId) })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function findOrderByIdFromDB(id) {
  const { ordersCollection } = await getCollections();
  return ordersCollection.findOne({ _id: new ObjectId(id) });
}

export async function getOrderDetailsPopulatedFromDB(id) {
  const { ordersCollection, paymentsCollection, reviewsCollection, usersCollection } =
    await getCollections();

  const order = await ordersCollection.findOne({ _id: new ObjectId(id) });
  if (!order) return null;

  const [payment, review, sellerDoc, buyerDoc] = await Promise.all([
    paymentsCollection.findOne(
      { orderId: id },
      { sort: { createdAt: -1 } }
    ),
    reviewsCollection.findOne({ orderId: id }),
    ObjectId.isValid(order.sellerId)
      ? usersCollection.findOne(
          { _id: new ObjectId(order.sellerId) },
          {
            projection: {
              name: 1,
              email: 1,
              phone: 1,
              businessName: 1,
              profileImage: 1,
              image: 1,
            },
          }
        )
      : null,
    ObjectId.isValid(order.buyerId)
      ? usersCollection.findOne(
          { _id: new ObjectId(order.buyerId) },
          { projection: { name: 1, email: 1, phone: 1, address: 1 } }
        )
      : null,
  ]);

  return { order, payment, review, seller: sellerDoc, buyer: buyerDoc };
}

export async function getAdminOrdersFromDB({
  status = "",
  paymentStatus = "",
  search = "",
  dateFrom = "",
  dateTo = "",
}) {
  const { ordersCollection } = await getCollections();
  const query = {};

  if (status && status !== "all") {
    query.status = status;
  }
  if (paymentStatus && paymentStatus !== "all") {
    query.paymentStatus = paymentStatus;
  }

  if (dateFrom || dateTo) {
    query.createdAt = {};
    if (dateFrom) {
      const start = new Date(dateFrom);
      if (!Number.isNaN(start.getTime())) query.createdAt.$gte = start;
    }
    if (dateTo) {
      const end = new Date(dateTo);
      if (!Number.isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }
    if (Object.keys(query.createdAt).length === 0) {
      delete query.createdAt;
    }
  }

  if (search) {
    const escaped = escapeRegex(search);
    const regex = new RegExp(escaped, "i");
    const orClauses = [
      { buyerName: regex },
      { buyerEmail: regex },
      { sellerName: regex },
      { sellerBusinessName: regex },
      { "listingSnapshot.title": regex },
    ];
    if (ObjectId.isValid(search)) {
      orClauses.push({ _id: new ObjectId(search) });
    }
    query.$or = orClauses;
  }

  return ordersCollection.find(query).sort({ createdAt: -1 }).toArray();
}
