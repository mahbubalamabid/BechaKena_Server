import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";

export async function createReviewInDB(data) {
  const { reviewsCollection } = await getCollections();
  const doc = {
    ...data,
    createdAt: new Date(),
  };
  const result = await reviewsCollection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function findReviewByOrderIdFromDB(orderId) {
  const { reviewsCollection } = await getCollections();
  return reviewsCollection.findOne({ orderId: String(orderId) });
}

export async function getReviewsByBuyerFromDB(reviewerId) {
  const { reviewsCollection } = await getCollections();
  return reviewsCollection
    .aggregate([
      { $match: { reviewerId: String(reviewerId) } },
      { $sort: { createdAt: -1 } },
      {
        $addFields: {
          listingObjId: {
            $cond: [
              { $regexMatch: { input: { $ifNull: ["$listingId", ""] }, regex: /^[0-9a-fA-F]{24}$/ } },
              { $toObjectId: "$listingId" },
              null,
            ],
          },
        },
      },
      {
        $lookup: {
          from: "listings",
          localField: "listingObjId",
          foreignField: "_id",
          as: "listing",
        },
      },
      {
        $addFields: {
          listingTitle: {
            $ifNull: [
              { $arrayElemAt: ["$listing.title", 0] },
              "$listingTitleSnapshot",
            ],
          },
        },
      },
      { $project: { listingObjId: 0, listing: 0 } },
    ])
    .toArray();
}

export async function getPublicTestimonialsFromDB(limit = 6) {
  const { reviewsCollection } = await getCollections();
  return reviewsCollection
    .find({ rating: { $gte: 4 } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
}

export async function getAllReviewsForAdminFromDB() {
  const { reviewsCollection } = await getCollections();
  return reviewsCollection.find({}).sort({ createdAt: -1 }).toArray();
}

export async function deleteReviewByIdInDB(id) {
  const { reviewsCollection } = await getCollections();
  return reviewsCollection.deleteOne({ _id: new ObjectId(id) });
}
