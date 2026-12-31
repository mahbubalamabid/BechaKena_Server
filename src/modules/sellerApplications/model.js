import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";

export async function findPendingApplicationByUserIdFromDB(userId) {
  const { sellerApplicationsCollection } = await getCollections();
  return sellerApplicationsCollection.findOne({
    userId: String(userId),
    status: "pending",
  });
}

export async function findLatestApplicationByUserIdFromDB(userId) {
  const { sellerApplicationsCollection } = await getCollections();
  return sellerApplicationsCollection.findOne(
    { userId: String(userId) },
    { sort: { createdAt: -1 } }
  );
}

export async function createSellerApplicationInDB(data) {
  const { sellerApplicationsCollection } = await getCollections();
  const doc = {
    ...data,
    status: "pending",
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date(),
  };
  const result = await sellerApplicationsCollection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function getAllSellerApplicationsFromDB({ status }) {
  const { sellerApplicationsCollection } = await getCollections();
  const match = {};
  if (status && status !== "all") {
    match.status = status;
  }

  return sellerApplicationsCollection
    .aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      {
        $addFields: {
          userObjId: {
            $cond: [
              { $regexMatch: { input: "$userId", regex: /^[0-9a-fA-F]{24}$/ } },
              { $toObjectId: "$userId" },
              null,
            ],
          },
        },
      },
      {
        $lookup: {
          from: "user",
          localField: "userObjId",
          foreignField: "_id",
          as: "applicant",
        },
      },
      {
        $unwind: {
          path: "$applicant",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          userObjId: 0,
          "applicant.password": 0,
        },
      },
    ])
    .toArray();
}

export async function findSellerApplicationByIdFromDB(id) {
  const { sellerApplicationsCollection } = await getCollections();
  return sellerApplicationsCollection.findOne({ _id: new ObjectId(id) });
}

export async function updateSellerApplicationDecisionInDB(
  id,
  { status, reviewedBy, rejectionReason = "" }
) {
  const { sellerApplicationsCollection } = await getCollections();
  return sellerApplicationsCollection.updateOne(
    { _id: new ObjectId(id), status: "pending" },
    {
      $set: {
        status,
        reviewedBy: String(reviewedBy),
        reviewedAt: new Date(),
        rejectionReason,
      },
    }
  );
}
