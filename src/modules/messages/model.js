import { getCollections } from "../../config/db.js";

export function buildConversationId(listingId, buyerId, sellerId) {
  return `${listingId}_${buyerId}_${sellerId}`;
}

export async function getConversationsForUserFromDB(userId) {
  const { messagesCollection } = await getCollections();
  return messagesCollection
    .aggregate([
      {
        $match: {
          $or: [{ buyerId: String(userId) }, { sellerId: String(userId) }],
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: "$conversationId",
          listingId: { $first: "$listingId" },
          listingTitle: { $first: "$listingTitle" },
          listingImage: { $first: "$listingImage" },
          buyerId: { $first: "$buyerId" },
          buyerName: { $first: "$buyerName" },
          sellerId: { $first: "$sellerId" },
          sellerName: { $first: "$sellerName" },
          lastMessage: { $first: "$text" },
          lastMessageAt: { $first: "$createdAt" },
          messageCount: { $sum: 1 },
        },
      },
      { $sort: { lastMessageAt: -1 } },
    ])
    .toArray();
}

export async function getMessagesInConversationFromDB(conversationId) {
  const { messagesCollection } = await getCollections();
  return messagesCollection
    .find({ conversationId })
    .sort({ createdAt: 1 })
    .limit(200)
    .toArray();
}

export async function createMessageInDB(doc) {
  const { messagesCollection } = await getCollections();
  const message = {
    ...doc,
    createdAt: new Date(),
  };
  const result = await messagesCollection.insertOne(message);
  return { ...message, _id: result.insertedId };
}
