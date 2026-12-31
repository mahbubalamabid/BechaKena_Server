import { ObjectId } from "mongodb";
import { getCollections } from "../../config/db.js";
import { PUBLIC_LISTING_STATUSES } from "../listings/model.js";

export async function getWishlistListingsFromDB(userId) {
  const { usersCollection, listingsCollection } = await getCollections();
  const userDoc = await usersCollection.findOne({ _id: new ObjectId(userId) });
  const rawIds = Array.isArray(userDoc?.wishlist) ? userDoc.wishlist : [];

  const objectIds = rawIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  if (objectIds.length === 0) return [];

  return listingsCollection
    .find({
      _id: { $in: objectIds },
      status: { $in: [...PUBLIC_LISTING_STATUSES, "sold"] },
    })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function addListingToWishlistInDB(userId, listingId) {
  const { usersCollection } = await getCollections();
  return usersCollection.updateOne(
    { _id: new ObjectId(userId) },
    {
      $addToSet: { wishlist: String(listingId) },
      $set: { updatedAt: new Date() },
    }
  );
}

export async function removeListingFromWishlistInDB(userId, listingId) {
  const { usersCollection } = await getCollections();
  return usersCollection.updateOne(
    { _id: new ObjectId(userId) },
    {
      $pull: { wishlist: String(listingId) },
      $set: { updatedAt: new Date() },
    }
  );
}
