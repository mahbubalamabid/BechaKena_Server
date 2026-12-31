import { normalizeUserDoc } from "../../middleware/verifyToken.js";
import { isValidHttpUrl, isValidObjectId, sanitizeString } from "../../utils/validators.js";
import { createNotificationInDB } from "../notifications/model.js";
import {
  findUserByIdFromDB,
  updateUserByIdInDB,
  syncSellerMetadataOnListingsInDB,
  getAllUsersForAdminFromDB,
  getUserDetailsWithStatsFromDB,
} from "./model.js";

export async function getMe(req, res) {
  return res.status(200).json({ user: req.user });
}

export async function updateMe(req, res) {
  try {
    const name = sanitizeString(req.body.name, 100);
    const profileImage =
      typeof req.body.profileImage === "string"
        ? req.body.profileImage.trim()
        : typeof req.body.image === "string"
          ? req.body.image.trim()
          : "";
    const phone = sanitizeString(req.body.phone, 30);
    const address = sanitizeString(req.body.address, 250);
    const businessName = sanitizeString(req.body.businessName, 120);
    const businessDescription = sanitizeString(req.body.businessDescription, 600);

    if (name.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Full name must be at least 2 characters long.",
      });
    }

    if (profileImage && !isValidHttpUrl(profileImage)) {
      return res.status(400).json({
        success: false,
        message: "Invalid profile image URL.",
      });
    }

    const updateFields = {
      name,
      image: profileImage,
      profileImage,
      phone,
      address,
    };

    if (req.user.role === "seller") {
      updateFields.businessName = businessName;
      updateFields.businessDescription = businessDescription;
    }

    await updateUserByIdInDB(req.user.id, updateFields);

    if (req.user.role === "seller") {
      await syncSellerMetadataOnListingsInDB(req.user.id, {
        sellerName: name,
        sellerBusinessName: businessName || name,
      });
    }

    const updatedDoc = await findUserByIdFromDB(req.user.id);
    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: normalizeUserDoc(updatedDoc),
    });
  } catch (error) {
    console.error("Error updating profile:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update profile." });
  }
}

export async function adminGetUsers(req, res) {
  try {
    const role = typeof req.query.role === "string" ? req.query.role.trim() : "";
    const sellerStatus =
      typeof req.query.sellerStatus === "string"
        ? req.query.sellerStatus.trim()
        : "";
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const users = await getAllUsersForAdminFromDB({
      role,
      sellerStatus,
      search,
    });

    return res.status(200).json(users.map(normalizeUserDoc));
  } catch (error) {
    console.error("Error fetching admin users:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load users." });
  }
}

export async function adminGetUserDetails(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid user ID." });
    }

    const { userDoc, orders, listings } = await getUserDetailsWithStatsFromDB(id);
    if (!userDoc) {
      return res
        .status(404)
        .json({ success: false, message: "User not found." });
    }

    return res.status(200).json({
      user: normalizeUserDoc(userDoc),
      orders,
      listings,
    });
  } catch (error) {
    console.error("Error fetching user details:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load user details." });
  }
}

export async function adminToggleBanUser(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid user ID." });
    }

    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot ban your own administrator account.",
      });
    }

    const rawBan =
      typeof req.body.isBanned === "boolean"
        ? req.body.isBanned
        : typeof req.body.isBlocked === "boolean"
          ? req.body.isBlocked
          : null;

    if (rawBan === null) {
      return res
        .status(400)
        .json({ success: false, message: "isBanned must be a boolean." });
    }

    const target = await findUserByIdFromDB(id);
    if (!target) {
      return res
        .status(404)
        .json({ success: false, message: "User not found." });
    }

    if (target.role === "admin") {
      return res.status(403).json({
        success: false,
        message: "Administrator accounts cannot be banned.",
      });
    }

    await updateUserByIdInDB(id, { isBanned: rawBan, isBlocked: rawBan });
    const updated = await findUserByIdFromDB(id);

    return res.status(200).json({
      success: true,
      message: rawBan ? "User has been banned." : "User has been unbanned.",
      user: normalizeUserDoc(updated),
    });
  } catch (error) {
    console.error("Error toggling user ban:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update user ban status." });
  }
}

export async function adminPromoteToSeller(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid user ID." });
    }

    const target = await findUserByIdFromDB(id);
    if (!target) {
      return res
        .status(404)
        .json({ success: false, message: "User not found." });
    }

    if (target.role === "admin") {
      return res.status(400).json({
        success: false,
        message: "Cannot change an administrator's role.",
      });
    }

    const businessName =
      sanitizeString(req.body?.businessName, 120) ||
      target.businessName ||
      `${target.name}'s Store`;

    await updateUserByIdInDB(id, {
      role: "seller",
      sellerStatus: "approved",
      businessName,
    });

    await createNotificationInDB({
      userId: id,
      type: "seller_approved",
      title: "Promoted to Approved Seller",
      message:
        "An administrator promoted your account to an approved seller on BechaKena.com.",
      link: "/dashboard/seller",
    });

    const updated = await findUserByIdFromDB(id);
    return res.status(200).json({
      success: true,
      message: "User promoted to approved seller.",
      user: normalizeUserDoc(updated),
    });
  } catch (error) {
    console.error("Error promoting user:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to promote user." });
  }
}

export async function adminUpdateSellerStatus(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid user ID." });
    }

    const sellerStatus =
      typeof req.body.sellerStatus === "string"
        ? req.body.sellerStatus.trim()
        : "";

    if (!["pending", "approved", "rejected"].includes(sellerStatus)) {
      return res.status(400).json({
        success: false,
        message: "sellerStatus must be pending, approved, or rejected.",
      });
    }

    const target = await findUserByIdFromDB(id);
    if (!target) {
      return res
        .status(404)
        .json({ success: false, message: "Seller not found." });
    }

    if (target.role === "admin") {
      return res.status(400).json({
        success: false,
        message: "Administrator accounts cannot be modified here.",
      });
    }

    await updateUserByIdInDB(id, {
      role: "seller",
      sellerStatus,
    });

    await createNotificationInDB({
      userId: id,
      type:
        sellerStatus === "approved" ? "seller_approved" : "seller_rejected",
      title:
        sellerStatus === "approved"
          ? "Seller Account Approved"
          : "Seller Status Updated",
      message:
        sellerStatus === "approved"
          ? "Your seller account is now approved! You can publish listings on BechaKena.com."
          : `Your seller account status has been updated to ${sellerStatus}.`,
      link: "/dashboard/seller",
    });

    const updated = await findUserByIdFromDB(id);
    return res.status(200).json({
      success: true,
      message: `Seller status updated to ${sellerStatus}.`,
      user: normalizeUserDoc(updated),
    });
  } catch (error) {
    console.error("Error updating seller status:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update seller status." });
  }
}
