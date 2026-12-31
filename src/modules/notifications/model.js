import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";

export async function createNotificationInDB({
  userId,
  type,
  title,
  message,
  link = "",
  meta = {},
}) {
  const { notificationsCollection } = await getCollections();
  const doc = {
    userId: String(userId),
    type: type || "info",
    title,
    message,
    link,
    meta,
    isRead: false,
    createdAt: new Date(),
  };
  const result = await notificationsCollection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function getNotificationsForUserFromDB(userId, limit = 30) {
  const { notificationsCollection } = await getCollections();
  return notificationsCollection
    .find({ userId: String(userId) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
}

export async function getUnreadNotificationCountFromDB(userId) {
  const { notificationsCollection } = await getCollections();
  return notificationsCollection.countDocuments({
    userId: String(userId),
    isRead: false,
  });
}

export async function markNotificationReadInDB(id, userId) {
  const { notificationsCollection } = await getCollections();
  return notificationsCollection.updateOne(
    { _id: new ObjectId(id), userId: String(userId) },
    { $set: { isRead: true } }
  );
}

export async function markAllNotificationsReadInDB(userId) {
  const { notificationsCollection } = await getCollections();
  return notificationsCollection.updateMany(
    { userId: String(userId), isRead: false },
    { $set: { isRead: true } }
  );
}
