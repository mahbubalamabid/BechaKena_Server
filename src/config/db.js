import { MongoClient } from "mongodb";

const globalForMongo = globalThis;

async function ensureIndexes(db) {
  if (!globalForMongo._appIndexesPromise) {
    globalForMongo._appIndexesPromise = (async () => {
      const categories = db.collection("categories");
      const listings = db.collection("listings");
      const orders = db.collection("orders");
      const payments = db.collection("payments");
      const reviews = db.collection("reviews");
      const sellerApplications = db.collection("sellerApplications");
      const notifications = db.collection("notifications");
      const messages = db.collection("messages");

      await payments
        .updateMany(
          { stripeSessionId: null },
          { $unset: { stripeSessionId: "" } }
        )
        .catch(() => {});
      const existingPayIndexes = await payments.indexes().catch(() => []);
      const oldSessionIdx = existingPayIndexes.find(
        (idx) =>
          idx.name === "stripeSessionId_1" && !idx.partialFilterExpression
      );
      if (oldSessionIdx) {
        await payments.dropIndex("stripeSessionId_1").catch(() => {});
      }

      await Promise.all([
        categories.createIndex({ name: 1 }, { unique: true }),
        categories.createIndex({ isActive: 1, createdAt: -1 }),
        listings.createIndex({ status: 1, categoryId: 1, createdAt: -1 }),
        listings.createIndex({ sellerId: 1, status: 1, createdAt: -1 }),
        listings.createIndex({ price: 1 }),
        listings.createIndex({ views: -1 }),
        listings.createIndex({ isFeatured: -1, createdAt: -1 }),
        orders.createIndex({ buyerId: 1, createdAt: -1 }),
        orders.createIndex({ sellerId: 1, createdAt: -1 }),
        orders.createIndex({ listingId: 1, createdAt: -1 }),
        payments.createIndex({ transactionId: 1 }, { unique: true }),
        payments.createIndex(
          { stripeSessionId: 1 },
          {
            unique: true,
            partialFilterExpression: { stripeSessionId: { $type: "string" } },
          }
        ),
        payments.createIndex({ orderId: 1, createdAt: -1 }),
        reviews.createIndex({ orderId: 1 }, { unique: true }),
        reviews.createIndex({ sellerId: 1, createdAt: -1 }),
        reviews.createIndex({ listingId: 1, createdAt: -1 }),
        sellerApplications.createIndex({ userId: 1, createdAt: -1 }),
        sellerApplications.createIndex({ status: 1, createdAt: -1 }),
        notifications.createIndex({ userId: 1, createdAt: -1 }),
        notifications.createIndex({ userId: 1, isRead: 1 }),
        messages.createIndex({ conversationId: 1, createdAt: 1 }),
        messages.createIndex({ listingId: 1, buyerId: 1, sellerId: 1 }),
      ]);
    })().catch((err) => {
      globalForMongo._appIndexesPromise = null;
      console.error("MongoDB index creation warning:", err.message);
    });
  }
  await globalForMongo._appIndexesPromise;
}

export async function connectDB() {
  const mongoUri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || "bechakenaDB";

  if (!mongoUri) {
    throw new Error("MONGODB_URI is not configured in environment variables.");
  }

  if (
    !globalForMongo._appMongoClient ||
    globalForMongo._appMongoUri !== mongoUri
  ) {
    const client = new MongoClient(mongoUri, {
      maxPoolSize: 10,
      minPoolSize: 1,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
    });

    client.on("topologyClosed", () => {
      globalForMongo._appMongoConnectPromise = null;
    });

    globalForMongo._appMongoClient = client;
    globalForMongo._appMongoUri = mongoUri;
    globalForMongo._appMongoConnectPromise = null;
    globalForMongo._appIndexesPromise = null;
  }

  if (!globalForMongo._appMongoConnectPromise) {
    globalForMongo._appMongoConnectPromise = globalForMongo._appMongoClient
      .connect()
      .catch((err) => {
        globalForMongo._appMongoConnectPromise = null;
        throw err;
      });
  }

  await globalForMongo._appMongoConnectPromise;
  const db = globalForMongo._appMongoClient.db(dbName);
  await ensureIndexes(db);
  globalForMongo._appDatabase = db;
  return db;
}

export function getDB() {
  if (!globalForMongo._appDatabase) {
    throw new Error("Database is not connected. Call connectDB() first.");
  }
  return globalForMongo._appDatabase;
}

export async function getCollections() {
  const db = await connectDB();
  return {
    db,
    usersCollection: db.collection("user"),
    categoriesCollection: db.collection("categories"),
    listingsCollection: db.collection("listings"),
    ordersCollection: db.collection("orders"),
    paymentsCollection: db.collection("payments"),
    reviewsCollection: db.collection("reviews"),
    sellerApplicationsCollection: db.collection("sellerApplications"),
    notificationsCollection: db.collection("notifications"),
    messagesCollection: db.collection("messages"),
  };
}
