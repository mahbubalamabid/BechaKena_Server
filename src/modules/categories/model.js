import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";

export async function getPublicCategoriesFromDB() {
  const { categoriesCollection, listingsCollection } = await getCollections();
  const categories = await categoriesCollection
    .find({ isActive: true })
    .sort({ name: 1 })
    .toArray();

  const counts = await listingsCollection
    .aggregate([
      { $match: { status: { $in: ["approved", "active"] } } },
      { $group: { _id: "$categoryId", listingCount: { $sum: 1 } } },
    ])
    .toArray();

  const countMap = new Map(counts.map((c) => [String(c._id), c.listingCount]));

  return categories.map((cat) => ({
    ...cat,
    listingCount: countMap.get(cat._id.toString()) || 0,
  }));
}

export async function getAllCategoriesForAdminFromDB() {
  const { categoriesCollection, listingsCollection } = await getCollections();
  const categories = await categoriesCollection
    .find({})
    .sort({ createdAt: -1 })
    .toArray();

  const counts = await listingsCollection
    .aggregate([{ $group: { _id: "$categoryId", listingCount: { $sum: 1 } } }])
    .toArray();

  const countMap = new Map(counts.map((c) => [String(c._id), c.listingCount]));

  return categories.map((cat) => ({
    ...cat,
    listingCount: countMap.get(cat._id.toString()) || 0,
  }));
}

export async function findCategoryByIdFromDB(id) {
  const { categoriesCollection } = await getCollections();
  return categoriesCollection.findOne({ _id: new ObjectId(id) });
}

export async function createCategoryInDB(data) {
  const { categoriesCollection } = await getCollections();
  const doc = {
    ...data,
    createdAt: new Date(),
  };
  const result = await categoriesCollection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function updateCategoryInDB(id, updateData) {
  const { categoriesCollection } = await getCollections();
  return categoriesCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: updateData }
  );
}

export async function countListingsInCategoryFromDB(categoryId) {
  const { listingsCollection } = await getCollections();
  return listingsCollection.countDocuments({ categoryId: String(categoryId) });
}

export async function deleteCategoryFromDB(id) {
  const { categoriesCollection } = await getCollections();
  return categoriesCollection.deleteOne({ _id: new ObjectId(id) });
}
