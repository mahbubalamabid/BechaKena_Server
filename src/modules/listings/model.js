import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";
import { escapeRegex } from "../../utils/validators.js";

export const LISTING_CONDITIONS = ["new", "like-new", "used", "refurbished"];
export const PUBLIC_LISTING_STATUSES = ["approved", "active"];

export async function getFeaturedListingsFromDB(limit = 6) {
  const { listingsCollection } = await getCollections();
  return listingsCollection
    .aggregate([
      {
        $match: {
          status: { $in: PUBLIC_LISTING_STATUSES },
        },
      },
      { $sort: { isFeatured: -1, views: -1, createdAt: -1 } },
      { $limit: limit },
      {
        $addFields: {
          catObjId: {
            $cond: [
              { $regexMatch: { input: { $ifNull: ["$categoryId", ""] }, regex: /^[0-9a-fA-F]{24}$/ } },
              { $toObjectId: "$categoryId" },
              null,
            ],
          },
        },
      },
      {
        $lookup: {
          from: "categories",
          localField: "catObjId",
          foreignField: "_id",
          as: "categoryDoc",
        },
      },
      {
        $addFields: {
          categoryName: {
            $ifNull: [{ $arrayElemAt: ["$categoryDoc.name", 0] }, "$categoryName"],
          },
        },
      },
      { $project: { catObjId: 0, categoryDoc: 0 } },
    ])
    .toArray();
}

export async function searchListingsFromDB({
  search = "",
  categoryId = "",
  minPrice,
  maxPrice,
  condition = "",
  location = "",
  sort = "newest",
  page = 1,
  limit = 9,
}) {
  const { listingsCollection } = await getCollections();
  const query = { status: { $in: PUBLIC_LISTING_STATUSES } };

  if (categoryId && categoryId !== "all" && categoryId !== "All") {
    query.categoryId = String(categoryId);
  }

  if (condition && condition !== "all" && condition !== "All") {
    query.condition = condition;
  }

  if (location && location !== "all" && location !== "All") {
    query.location = new RegExp(escapeRegex(location), "i");
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    query.$or = [
      { title: regex },
      { description: regex },
      { location: regex },
      { categoryName: regex },
    ];
  }

  if (Number.isFinite(minPrice) && minPrice >= 0) {
    query.price = { ...(query.price || {}), $gte: minPrice };
  }
  if (Number.isFinite(maxPrice) && maxPrice > 0) {
    query.price = { ...(query.price || {}), $lte: maxPrice };
  }

  let sortObj = { isFeatured: -1, createdAt: -1 };
  if (sort === "price_asc") {
    sortObj = { price: 1, createdAt: -1 };
  } else if (sort === "price_desc") {
    sortObj = { price: -1, createdAt: -1 };
  } else if (sort === "popular") {
    sortObj = { views: -1, createdAt: -1 };
  } else if (sort === "newest") {
    sortObj = { createdAt: -1 };
  }

  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 9, 1), 36);
  const skip = (safePage - 1) * safeLimit;

  const [listings, totalResults, distinctLocations] = await Promise.all([
    listingsCollection
      .aggregate([
        { $match: query },
        { $sort: sortObj },
        { $skip: skip },
        { $limit: safeLimit },
        {
          $addFields: {
            catObjId: {
              $cond: [
                { $regexMatch: { input: { $ifNull: ["$categoryId", ""] }, regex: /^[0-9a-fA-F]{24}$/ } },
                { $toObjectId: "$categoryId" },
                null,
              ],
            },
          },
        },
        {
          $lookup: {
            from: "categories",
            localField: "catObjId",
            foreignField: "_id",
            as: "categoryDoc",
          },
        },
        {
          $addFields: {
            categoryName: {
              $ifNull: [{ $arrayElemAt: ["$categoryDoc.name", 0] }, "$categoryName"],
            },
          },
        },
        { $project: { catObjId: 0, categoryDoc: 0 } },
      ])
      .toArray(),
    listingsCollection.countDocuments(query),
    listingsCollection.distinct("location", {
      status: { $in: PUBLIC_LISTING_STATUSES },
    }),
  ]);

  const totalPages = Math.max(Math.ceil(totalResults / safeLimit), 1);

  return {
    listings,
    pagination: {
      currentPage: safePage,
      totalPages,
      totalResults,
      pageSize: safeLimit,
    },
    locations: distinctLocations.filter(Boolean).sort(),
  };
}

export async function findListingByIdFromDB(id) {
  const { listingsCollection } = await getCollections();
  return listingsCollection.findOne({ _id: new ObjectId(id) });
}

export async function incrementListingViewsInDB(id) {
  const { listingsCollection } = await getCollections();
  return listingsCollection.updateOne(
    { _id: new ObjectId(id) },
    { $inc: { views: 1 } }
  );
}

export async function getSellerListingsWithSalesFromDB(sellerId) {
  const { listingsCollection } = await getCollections();
  return listingsCollection
    .aggregate([
      { $match: { sellerId: String(sellerId) } },
      { $sort: { createdAt: -1 } },
      {
        $addFields: {
          listingIdStr: { $toString: "$_id" },
          catObjId: {
            $cond: [
              { $regexMatch: { input: { $ifNull: ["$categoryId", ""] }, regex: /^[0-9a-fA-F]{24}$/ } },
              { $toObjectId: "$categoryId" },
              null,
            ],
          },
        },
      },
      {
        $lookup: {
          from: "categories",
          localField: "catObjId",
          foreignField: "_id",
          as: "categoryDoc",
        },
      },
      {
        $lookup: {
          from: "orders",
          let: { lid: "$listingIdStr" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$listingId", "$$lid"] },
                    { $eq: ["$paymentStatus", "paid"] },
                  ],
                },
              },
            },
          ],
          as: "paidOrders",
        },
      },
      {
        $addFields: {
          categoryName: {
            $ifNull: [{ $arrayElemAt: ["$categoryDoc.name", 0] }, "$categoryName"],
          },
          salesCount: { $size: "$paidOrders" },
          salesRevenue: { $sum: "$paidOrders.amount" },
        },
      },
      { $project: { listingIdStr: 0, catObjId: 0, categoryDoc: 0, paidOrders: 0 } },
    ])
    .toArray();
}

export async function getAdminAllListingsFromDB({
  status = "",
  categoryId = "",
  condition = "",
  search = "",
  sort = "newest",
}) {
  const { listingsCollection } = await getCollections();
  const query = {};

  if (status && status !== "all") {
    query.status = status;
  }
  if (categoryId && categoryId !== "all") {
    query.categoryId = String(categoryId);
  }
  if (condition && condition !== "all") {
    query.condition = condition;
  }
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    query.$or = [
      { title: regex },
      { description: regex },
      { location: regex },
      { sellerName: regex },
      { sellerBusinessName: regex },
      { sellerEmail: regex },
    ];
  }

  let sortObj = { createdAt: -1 };
  if (sort === "price_asc") sortObj = { price: 1 };
  else if (sort === "price_desc") sortObj = { price: -1 };
  else if (sort === "popular") sortObj = { views: -1 };

  return listingsCollection.find(query).sort(sortObj).toArray();
}

export async function createListingInDB(data) {
  const { listingsCollection } = await getCollections();
  const now = new Date();
  const doc = {
    ...data,
    views: 0,
    isFeatured: false,
    featuredRequested: Boolean(data.featuredRequested),
    createdAt: now,
    updatedAt: now,
  };
  const result = await listingsCollection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function updateListingInDB(id, updateFields) {
  const { listingsCollection } = await getCollections();
  return listingsCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { ...updateFields, updatedAt: new Date() } }
  );
}

export async function deleteListingInDB(id) {
  const { listingsCollection } = await getCollections();
  return listingsCollection.deleteOne({ _id: new ObjectId(id) });
}
