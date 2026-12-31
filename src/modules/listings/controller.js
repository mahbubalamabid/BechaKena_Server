import { getCollections } from "../../config/db.js";
import {
  isValidHttpUrl,
  isValidObjectId,
  sanitizeString,
} from "../../utils/validators.js";
import { findCategoryByIdFromDB } from "../categories/model.js";
import { createNotificationInDB } from "../notifications/model.js";
import { findUserByIdFromDB } from "../users/model.js";
import { sendListingDecisionEmail } from "../../services/emailService.js";
import {
  LISTING_CONDITIONS,
  PUBLIC_LISTING_STATUSES,
  getFeaturedListingsFromDB,
  searchListingsFromDB,
  findListingByIdFromDB,
  incrementListingViewsInDB,
  getSellerListingsWithSalesFromDB,
  getAdminAllListingsFromDB,
  createListingInDB,
  updateListingInDB,
  deleteListingInDB,
} from "./model.js";

async function validateListingPayload(body) {
  const title = sanitizeString(body.title, 140);
  const description = sanitizeString(body.description, 2000);
  const categoryId =
    typeof body.categoryId === "string" ? body.categoryId.trim() : "";
  const condition =
    typeof body.condition === "string" ? body.condition.trim() : "";
  const location = sanitizeString(body.location, 100);
  const price = Number(body.price);

  const rawImages = Array.isArray(body.images) ? body.images : [];
  const images = rawImages
    .map((img) => (typeof img === "string" ? img.trim() : ""))
    .filter((img) => img && isValidHttpUrl(img))
    .slice(0, 5);

  if (title.length < 3) {
    return { error: "Listing title must be at least 3 characters long." };
  }
  if (description.length < 15) {
    return { error: "Description must be at least 15 characters long." };
  }
  if (!isValidObjectId(categoryId)) {
    return { error: "Please select a valid category." };
  }

  const category = await findCategoryByIdFromDB(categoryId);
  if (!category || !category.isActive) {
    return { error: "Selected category does not exist or is inactive." };
  }

  if (!LISTING_CONDITIONS.includes(condition)) {
    return {
      error: "Condition must be one of: new, like-new, used, or refurbished.",
    };
  }
  if (!Number.isFinite(price) || price < 60) {
    return {
      error: "Price must be at least ৳60 BDT to support online checkout.",
    };
  }
  if (location.length < 2) {
    return { error: "Item location (area / city) is required." };
  }
  if (images.length === 0) {
    return { error: "At least one valid listing image is required." };
  }

  return {
    data: {
      title,
      description,
      categoryId,
      categoryName: category.name,
      condition,
      price: Math.round(price),
      location,
      images,
      featuredRequested: Boolean(body.featuredRequested),
    },
  };
}

export async function getFeaturedListings(req, res) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 6, 1), 12);
    const listings = await getFeaturedListingsFromDB(limit);
    return res.status(200).json(listings);
  } catch (error) {
    console.error("Error fetching featured listings:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load featured listings." });
  }
}

export async function browseListings(req, res) {
  try {
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const categoryId =
      typeof req.query.categoryId === "string"
        ? req.query.categoryId.trim()
        : typeof req.query.category === "string"
          ? req.query.category.trim()
          : "";
    const condition =
      typeof req.query.condition === "string" ? req.query.condition.trim() : "";
    const location =
      typeof req.query.location === "string" ? req.query.location.trim() : "";
    const sort =
      typeof req.query.sort === "string" ? req.query.sort.trim() : "newest";

    const rawMin = req.query.minPrice;
    const rawMax = req.query.maxPrice;
    const minPrice =
      rawMin !== undefined && rawMin !== "" ? Number(rawMin) : NaN;
    const maxPrice =
      rawMax !== undefined && rawMax !== "" ? Number(rawMax) : NaN;

    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 9;

    const result = await searchListingsFromDB({
      search,
      categoryId,
      minPrice,
      maxPrice,
      condition,
      location,
      sort,
      page,
      limit,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error browsing listings:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load listings." });
  }
}

export async function getListingById(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    const listing = await findListingByIdFromDB(id);
    if (!listing) {
      return res
        .status(404)
        .json({ success: false, message: "Listing not found." });
    }

    const isOwner = req.user && listing.sellerId === req.user.id;
    const isAdmin = req.user && req.user.role === "admin";
    const isPublic = PUBLIC_LISTING_STATUSES.includes(listing.status);

    if (!isPublic && listing.status !== "sold" && !isOwner && !isAdmin) {
      return res.status(404).json({
        success: false,
        message: "This listing is currently unavailable.",
      });
    }

    if (isPublic && !isOwner) {
      await incrementListingViewsInDB(id);
      listing.views = (listing.views || 0) + 1;
    }

    const { categoriesCollection, reviewsCollection, usersCollection } =
      await getCollections();

    const [categoryDoc, sellerDoc, sellerReviews, sellerStatsAgg] =
      await Promise.all([
        isValidObjectId(listing.categoryId)
          ? categoriesCollection.findOne({
              _id: new ObjectIdCompat(listing.categoryId),
            })
          : null,
        isValidObjectId(listing.sellerId)
          ? usersCollection.findOne(
              { _id: new ObjectIdCompat(listing.sellerId) },
              {
                projection: {
                  name: 1,
                  businessName: 1,
                  businessDescription: 1,
                  profileImage: 1,
                  image: 1,
                  createdAt: 1,
                },
              }
            )
          : null,
        reviewsCollection
          .find({ sellerId: listing.sellerId })
          .sort({ createdAt: -1 })
          .limit(10)
          .toArray(),
        reviewsCollection
          .aggregate([
            { $match: { sellerId: listing.sellerId } },
            {
              $group: {
                _id: "$sellerId",
                avgRating: { $avg: "$rating" },
                reviewCount: { $sum: 1 },
              },
            },
          ])
          .toArray(),
      ]);

    const ratingStats = sellerStatsAgg[0] || {
      avgRating: 0,
      reviewCount: 0,
    };

    return res.status(200).json({
      ...listing,
      categoryName: categoryDoc?.name || listing.categoryName || "General",
      seller: sellerDoc
        ? {
            id: sellerDoc._id.toString(),
            name: sellerDoc.name || "",
            businessName: sellerDoc.businessName || sellerDoc.name || "",
            businessDescription: sellerDoc.businessDescription || "",
            profileImage: sellerDoc.profileImage || sellerDoc.image || "",
            memberSince: sellerDoc.createdAt || null,
            avgRating: Number((ratingStats.avgRating || 0).toFixed(1)),
            reviewCount: ratingStats.reviewCount || 0,
          }
        : null,
      reviews: sellerReviews,
    });
  } catch (error) {
    console.error("Error fetching listing details:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load listing details." });
  }
}

import { ObjectId as ObjectIdCompat } from "mongodb";

export async function getMySellerListings(req, res) {
  try {
    const listings = await getSellerListingsWithSalesFromDB(req.user.id);
    return res.status(200).json(listings);
  } catch (error) {
    console.error("Error loading seller listings:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load your listings." });
  }
}

export async function createListing(req, res) {
  try {
    const validation = await validateListingPayload(req.body);
    if (validation.error) {
      return res.status(400).json({ success: false, message: validation.error });
    }

    const listing = await createListingInDB({
      ...validation.data,
      sellerId: req.user.id,
      sellerName: req.user.name || "",
      sellerEmail: req.user.email || "",
      sellerBusinessName:
        req.user.businessName || req.user.name || "Verified Seller",
      status: "pending",
    });

    return res.status(201).json({
      success: true,
      message: "Listing submitted and awaiting admin approval.",
      listing,
    });
  } catch (error) {
    console.error("Error creating listing:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to create listing." });
  }
}

export async function updateSellerListing(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    const existing = await findListingByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Listing not found." });
    }

    if (existing.sellerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only edit your own listings.",
      });
    }

    if (existing.status === "sold") {
      return res.status(400).json({
        success: false,
        message: "Sold listings cannot be edited.",
      });
    }

    const validation = await validateListingPayload(req.body);
    if (validation.error) {
      return res.status(400).json({ success: false, message: validation.error });
    }

    const nextStatus =
      existing.status === "rejected" ? "pending" : existing.status;

    const updateFields = {
      ...validation.data,
      status: nextStatus,
      sellerBusinessName:
        req.user.businessName || existing.sellerBusinessName || req.user.name,
    };

    await updateListingInDB(id, updateFields);

    if (validation.data.price < Number(existing.price)) {
      const { usersCollection } = await getCollections();
      const watchers = await usersCollection
        .find({ wishlist: id }, { projection: { _id: 1 } })
        .toArray();

      await Promise.all(
        watchers.map((watcher) =>
          createNotificationInDB({
            userId: watcher._id.toString(),
            type: "price_drop",
            title: "Price Drop on Saved Listing!",
            message: `"${validation.data.title}" dropped from ৳${existing.price} to ৳${validation.data.price}.`,
            link: `/listings/${id}`,
          })
        )
      );
    }

    const updated = await findListingByIdFromDB(id);
    return res.status(200).json({
      success: true,
      message:
        nextStatus === "pending"
          ? "Listing updated and resubmitted for approval."
          : "Listing updated successfully.",
      listing: updated,
    });
  } catch (error) {
    console.error("Error updating listing:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update listing." });
  }
}

export async function togglePromoteListing(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    const existing = await findListingByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Listing not found." });
    }

    if (existing.sellerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only promote your own listings.",
      });
    }

    if (!PUBLIC_LISTING_STATUSES.includes(existing.status)) {
      return res.status(400).json({
        success: false,
        message: "Only approved listings can be promoted.",
      });
    }

    const nextFeatured = !existing.isFeatured;
    await updateListingInDB(id, {
      isFeatured: nextFeatured,
      featuredRequested: nextFeatured,
    });

    return res.status(200).json({
      success: true,
      isFeatured: nextFeatured,
      message: nextFeatured
        ? "Listing promoted to Featured Listings!"
        : "Listing removed from Featured Listings.",
    });
  } catch (error) {
    console.error("Error promoting listing:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update featured status." });
  }
}

export async function deleteSellerListing(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    const existing = await findListingByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Listing not found." });
    }

    if (existing.sellerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only delete your own listings.",
      });
    }

    // Never destroy historical orders: if orders exist, block if active/paid-unfulfilled, or keep order snapshots intact
    const { ordersCollection } = await getCollections();
    const activeOrdersCount = await ordersCollection.countDocuments({
      listingId: id,
      status: { $in: ["confirmed", "shipped"] },
    });

    if (activeOrdersCount > 0) {
      return res.status(409).json({
        success: false,
        message:
          "Cannot delete a listing with active confirmed or shipped orders.",
      });
    }

    await deleteListingInDB(id);
    return res.status(200).json({
      success: true,
      message:
        "Listing deleted successfully. Historical order records remain preserved.",
    });
  } catch (error) {
    console.error("Error deleting listing:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to delete listing." });
  }
}

export async function adminGetListings(req, res) {
  try {
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const categoryId =
      typeof req.query.categoryId === "string"
        ? req.query.categoryId.trim()
        : "";
    const condition =
      typeof req.query.condition === "string" ? req.query.condition.trim() : "";
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const sort =
      typeof req.query.sort === "string" ? req.query.sort.trim() : "newest";

    const listings = await getAdminAllListingsFromDB({
      status,
      categoryId,
      condition,
      search,
      sort,
    });

    return res.status(200).json(listings);
  } catch (error) {
    console.error("Error loading admin listings:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load listings." });
  }
}

export async function adminUpdateListingStatus(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    const existing = await findListingByIdFromDB(id);
    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Listing not found." });
    }

    const updateFields = {};
    if (typeof req.body.status === "string") {
      const nextStatus = req.body.status.trim();
      if (
        !["pending", "approved", "rejected", "sold", "active"].includes(
          nextStatus
        )
      ) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid listing status." });
      }
      updateFields.status = nextStatus;
    }

    if (typeof req.body.isFeatured === "boolean") {
      updateFields.isFeatured = req.body.isFeatured;
    }

    if (Object.keys(updateFields).length === 0) {
      return res.status(400).json({
        success: false,
        message: "Provide status or isFeatured to update.",
      });
    }

    await updateListingInDB(id, updateFields);

    if (
      updateFields.status === "approved" ||
      updateFields.status === "rejected"
    ) {
      await createNotificationInDB({
        userId: existing.sellerId,
        type:
          updateFields.status === "approved"
            ? "listing_approved"
            : "listing_rejected",
        title:
          updateFields.status === "approved"
            ? "Listing Approved!"
            : "Listing Rejected",
        message:
          updateFields.status === "approved"
            ? `Your listing "${existing.title}" is now approved and live on BechaKena.com.`
            : `Your listing "${existing.title}" was rejected by moderation.`,
        link: "/dashboard/seller/listings",
      });

      const sellerDoc = isValidObjectId(existing.sellerId)
        ? await findUserByIdFromDB(existing.sellerId)
        : null;
      if (sellerDoc?.email) {
        await sendListingDecisionEmail({
          to: sellerDoc.email,
          sellerName: sellerDoc.name,
          listingTitle: existing.title,
          status: updateFields.status,
        });
      }
    }

    const updated = await findListingByIdFromDB(id);
    return res.status(200).json({
      success: true,
      message: "Listing updated successfully.",
      listing: updated,
    });
  } catch (error) {
    console.error("Error updating listing status:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update listing." });
  }
}

export async function adminDeleteListing(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid listing ID." });
    }

    const result = await deleteListingInDB(id);
    if (result.deletedCount === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Listing not found." });
    }

    return res.status(200).json({
      success: true,
      message: "Listing removed by administrator.",
    });
  } catch (error) {
    console.error("Error deleting listing as admin:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to remove listing." });
  }
}
