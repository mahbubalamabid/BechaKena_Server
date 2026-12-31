import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";
import { escapeRegex } from "../../utils/validators.js";

export async function findUserByIdFromDB(id) {
  const { usersCollection } = await getCollections();
  return usersCollection.findOne({ _id: new ObjectId(id) });
}

export async function updateUserByIdInDB(id, updateFields) {
  const { usersCollection } = await getCollections();
  return usersCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { ...updateFields, updatedAt: new Date() } }
  );
}

export async function syncSellerMetadataOnListingsInDB(sellerId, fields) {
  const { listingsCollection } = await getCollections();
  return listingsCollection.updateMany(
    { sellerId: String(sellerId) },
    { $set: fields }
  );
}

export async function getAllUsersForAdminFromDB({ role, sellerStatus, search }) {
  const { usersCollection } = await getCollections();
  const query = {};

  if (role && role !== "all") {
    query.role = role;
  }
  if (sellerStatus && sellerStatus !== "all") {
    query.sellerStatus = sellerStatus;
  }
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    query.$or = [
      { name: regex },
      { email: regex },
      { businessName: regex },
    ];
  }

  return usersCollection.find(query).sort({ createdAt: -1 }).toArray();
}

export async function getUserDetailsWithStatsFromDB(userId) {
  const { usersCollection, ordersCollection, listingsCollection } =
    await getCollections();

  const [userDoc, orders, listings] = await Promise.all([
    usersCollection.findOne({ _id: new ObjectId(userId) }),
    ordersCollection.find({ buyerId: String(userId) }).sort({ createdAt: -1 }).toArray(),
    listingsCollection.find({ sellerId: String(userId) }).sort({ createdAt: -1 }).toArray(),
  ]);

  return { userDoc, orders, listings };
}
