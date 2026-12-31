import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";

export async function getAdminAnalyticsFromDB() {
  const {
    usersCollection,
    listingsCollection,
    ordersCollection,
    paymentsCollection,
    sellerApplicationsCollection,
  } = await getCollections();

  const [
    userRoleStats,
    sellerStatusStats,
    pendingApplicationsCount,
    listingStatusStats,
    popularCategories,
    monthlyListingTrends,
    orderCountAgg,
    monthlyOrderTrends,
    revenueTotalAgg,
    monthlyRevenueTrends,
    sellerApprovalTrends,
  ] = await Promise.all([
    usersCollection
      .aggregate([
        { $group: { _id: { $ifNull: ["$role", "user"] }, count: { $sum: 1 } } },
      ])
      .toArray(),
    usersCollection
      .aggregate([
        { $match: { role: "seller" } },
        {
          $group: {
            _id: { $ifNull: ["$sellerStatus", "pending"] },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    sellerApplicationsCollection.countDocuments({ status: "pending" }),
    listingsCollection
      .aggregate([
        {
          $group: {
            _id: { $ifNull: ["$status", "pending"] },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    listingsCollection
      .aggregate([
        {
          $addFields: {
            catObjId: {
              $cond: [
                {
                  $regexMatch: {
                    input: { $ifNull: ["$categoryId", ""] },
                    regex: /^[0-9a-fA-F]{24}$/,
                  },
                },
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
          $group: {
            _id: {
              $ifNull: [
                { $arrayElemAt: ["$categoryDoc.name", 0] },
                { $ifNull: ["$categoryName", "Uncategorized"] },
              ],
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 8 },
        { $project: { _id: 0, category: "$_id", count: 1 } },
      ])
      .toArray(),
    listingsCollection
      .aggregate([
        { $match: { createdAt: { $type: "date" } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        { $limit: 12 },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            count: 1,
          },
        },
      ])
      .toArray(),
    ordersCollection
      .aggregate([
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .aggregate([
        { $match: { createdAt: { $type: "date" } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            orders: { $sum: 1 },
            volume: { $sum: "$amount" },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        { $limit: 12 },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            orders: 1,
            volume: 1,
          },
        },
      ])
      .toArray(),
    paymentsCollection
      .aggregate([
        { $match: { status: "paid" } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: "$amount" },
            paidTransactions: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    paymentsCollection
      .aggregate([
        { $match: { status: "paid", createdAt: { $type: "date" } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            revenue: { $sum: "$amount" },
            transactions: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        { $limit: 12 },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            revenue: 1,
            transactions: 1,
          },
        },
      ])
      .toArray(),
    sellerApplicationsCollection
      .aggregate([
        { $match: { createdAt: { $type: "date" } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
              status: "$status",
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            status: "$_id.status",
            count: 1,
          },
        },
      ])
      .toArray(),
  ]);

  const roleMap = Object.fromEntries(userRoleStats.map((r) => [r._id, r.count]));
  const sellerMap = Object.fromEntries(
    sellerStatusStats.map((s) => [s._id, s.count])
  );
  const listingMap = Object.fromEntries(
    listingStatusStats.map((l) => [l._id, l.count])
  );

  const totalUsers = Object.values(roleMap).reduce((a, b) => a + b, 0);
  const totalSellers = roleMap.seller || 0;
  const totalListings = Object.values(listingMap).reduce((a, b) => a + b, 0);

  return {
    totalUsers,
    totalBuyers: roleMap.user || 0,
    totalSellers,
    pendingSellers: sellerMap.pending || 0,
    approvedSellers: sellerMap.approved || 0,
    rejectedSellers: sellerMap.rejected || 0,
    pendingSellerApplications: pendingApplicationsCount,
    totalListings,
    listingStatusDistribution: {
      approved: (listingMap.approved || 0) + (listingMap.active || 0),
      pending: listingMap.pending || 0,
      rejected: listingMap.rejected || 0,
      sold: listingMap.sold || 0,
    },
    totalOrders: orderCountAgg[0]?.totalOrders || 0,
    totalRevenue: Math.round(revenueTotalAgg[0]?.totalRevenue || 0),
    paidTransactions: revenueTotalAgg[0]?.paidTransactions || 0,
    monthlyRevenue: monthlyRevenueTrends,
    monthlyOrderTrends,
    monthlyListingTrends,
    popularCategories,
    sellerApprovalTrends,
  };
}

export async function getSellerAnalyticsFromDB(sellerId) {
  const { listingsCollection, ordersCollection } = await getCollections();
  const sid = String(sellerId);

  const [
    listingStats,
    orderStats,
    pendingShipments,
    monthlySalesTrends,
    recentOrders,
  ] = await Promise.all([
    listingsCollection
      .aggregate([
        { $match: { sellerId: sid } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .aggregate([
        { $match: { sellerId: sid } },
        {
          $group: {
            _id: null,
            totalOrdersReceived: { $sum: 1 },
            paidOrders: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] },
            },
            totalSalesRevenue: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
              },
            },
          },
        },
      ])
      .toArray(),
    ordersCollection.countDocuments({
      sellerId: sid,
      paymentStatus: "paid",
      status: "confirmed",
    }),
    ordersCollection
      .aggregate([
        {
          $match: {
            sellerId: sid,
            paymentStatus: "paid",
            createdAt: { $type: "date" },
          },
        },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            sales: { $sum: 1 },
            revenue: { $sum: "$amount" },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        { $limit: 12 },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            sales: 1,
            revenue: 1,
          },
        },
      ])
      .toArray(),
    ordersCollection
      .find({ sellerId: sid })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray(),
  ]);

  const lMap = Object.fromEntries(listingStats.map((l) => [l._id, l.count]));
  const activeListings = (lMap.approved || 0) + (lMap.active || 0);
  const pendingListings = lMap.pending || 0;
  const soldListings = lMap.sold || 0;
  const rejectedListings = lMap.rejected || 0;
  const totalListings =
    activeListings + pendingListings + soldListings + rejectedListings;

  return {
    totalListings,
    activeListings,
    pendingListings,
    soldListings,
    rejectedListings,
    totalOrdersReceived: orderStats[0]?.totalOrdersReceived || 0,
    totalSales: orderStats[0]?.paidOrders || 0,
    totalSalesRevenue: Math.round(orderStats[0]?.totalSalesRevenue || 0),
    pendingShipments,
    monthlySalesTrends,
    recentOrders,
  };
}

export async function getBuyerAnalyticsFromDB(buyerId) {
  const { usersCollection, ordersCollection, reviewsCollection } =
    await getCollections();
  const bid = String(buyerId);

  const [orderSummary, wishlistAgg, recentOrders, recentReviews] =
    await Promise.all([
      ordersCollection
        .aggregate([
          { $match: { buyerId: bid } },
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              totalAmountSpent: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
                },
              },
            },
          },
        ])
        .toArray(),
      usersCollection
        .aggregate([
          { $match: { _id: new ObjectId(bid) } },
          {
            $project: {
              wishlistCount: {
                $size: { $ifNull: ["$wishlist", []] },
              },
            },
          },
        ])
        .toArray(),
      ordersCollection
        .find({ buyerId: bid })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      reviewsCollection
        .find({ reviewerId: bid })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);

  return {
    totalOrders: orderSummary[0]?.totalOrders || 0,
    totalAmountSpent: Math.round(orderSummary[0]?.totalAmountSpent || 0),
    wishlistCount: wishlistAgg[0]?.wishlistCount || 0,
    recentOrders,
    recentReviews,
  };
}
