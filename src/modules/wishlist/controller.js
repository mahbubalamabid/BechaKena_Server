import { isValidObjectId } from "../../utils/validators.js";
import {
  findListingByIdFromDB,
  PUBLIC_LISTING_STATUSES,
} from "../listings/model.js";
import {
  getWishlistListingsFromDB,
  addListingToWishlistInDB,
  removeListingFromWishlistInDB,
} from "./model.js";

export async function getMyWishlist(req, res) {
  try {
    const items = await getWishlistListingsFromDB(req.user.id);
    return res.status(200).json({ items, ids: items.map((i) => i._id.toString()) });
  } catch (error) {
    console.error("Error loading wishlist:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load wishlist." });
  }
}

export async function addToWishlist(req, res) {
  try {
    const { listingId } = req.params;
    if (!isValidObjectId(listingId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    const listing = await findListingByIdFromDB(listingId);
    if (!listing || !PUBLIC_LISTING_STATUSES.includes(listing.status)) {
      return res.status(404).json({
        success: false,
        message: "Listing not found or unavailable.",
      });
    }

    await addListingToWishlistInDB(req.user.id, listingId);
    return res.status(200).json({
      success: true,
      message: "Added to your wishlist.",
    });
  } catch (error) {
    console.error("Error adding to wishlist:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to save to wishlist." });
  }
}

export async function removeFromWishlist(req, res) {
  try {
    const { listingId } = req.params;
    if (!isValidObjectId(listingId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    await removeListingFromWishlistInDB(req.user.id, listingId);
    return res.status(200).json({
      success: true,
      message: "Removed from your wishlist.",
    });
  } catch (error) {
    console.error("Error removing from wishlist:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to remove from wishlist." });
  }
}
