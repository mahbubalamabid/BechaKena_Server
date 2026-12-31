import {
  isValidHttpUrl,
  isValidObjectId,
  sanitizeString,
} from "../../utils/validators.js";
import { findUserByIdFromDB, updateUserByIdInDB } from "../users/model.js";
import { createNotificationInDB } from "../notifications/model.js";
import { sendSellerApplicationDecisionEmail } from "../../services/emailService.js";
import {
  findPendingApplicationByUserIdFromDB,
  findLatestApplicationByUserIdFromDB,
  createSellerApplicationInDB,
  getAllSellerApplicationsFromDB,
  findSellerApplicationByIdFromDB,
  updateSellerApplicationDecisionInDB,
} from "./model.js";

export async function getMySellerApplication(req, res) {
  try {
    const application = await findLatestApplicationByUserIdFromDB(req.user.id);
    return res.status(200).json({ application });
  } catch (error) {
    console.error("Error loading seller application:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load application." });
  }
}

export async function submitSellerApplication(req, res) {
  try {
    if (req.user.role === "admin") {
      return res.status(400).json({
        success: false,
        message: "Administrators cannot apply as sellers.",
      });
    }

    if (req.user.role === "seller" && req.user.sellerStatus === "approved") {
      return res.status(400).json({
        success: false,
        message: "Your account is already an approved seller.",
      });
    }

    const existingPending = await findPendingApplicationByUserIdFromDB(
      req.user.id
    );
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: "You already have a pending seller application under review.",
      });
    }

    const businessName = sanitizeString(req.body.businessName, 120);
    const businessDescription = sanitizeString(req.body.businessDescription, 800);
    const nidOrDocument =
      typeof req.body.nidOrDocument === "string"
        ? req.body.nidOrDocument.trim()
        : "";

    if (businessName.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Business name must be at least 2 characters long.",
      });
    }

    if (businessDescription.length < 15) {
      return res.status(400).json({
        success: false,
        message: "Business description must be at least 15 characters long.",
      });
    }

    if (!isValidHttpUrl(nidOrDocument)) {
      return res.status(400).json({
        success: false,
        message: "Please upload a valid NID or verification document image.",
      });
    }

    const application = await createSellerApplicationInDB({
      userId: req.user.id,
      businessName,
      businessDescription,
      nidOrDocument,
    });

    await updateUserByIdInDB(req.user.id, {
      businessName,
      businessDescription,
      ...(req.user.role === "seller" ? { sellerStatus: "pending" } : {}),
    });

    return res.status(201).json({
      success: true,
      message: "Seller application submitted! Waiting for admin approval.",
      application,
    });
  } catch (error) {
    console.error("Error submitting seller application:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to submit seller application.",
    });
  }
}

export async function adminGetSellerApplications(req, res) {
  try {
    const status =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const applications = await getAllSellerApplicationsFromDB({ status });
    return res.status(200).json(applications);
  } catch (error) {
    console.error("Error loading seller applications:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to load seller applications.",
    });
  }
}

export async function adminDecideSellerApplication(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid application ID." });
    }

    const status =
      typeof req.body.status === "string" ? req.body.status.trim() : "";
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Decision status must be approved or rejected.",
      });
    }

    const rejectionReason = sanitizeString(req.body.rejectionReason, 300);
    const application = await findSellerApplicationByIdFromDB(id);

    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "Seller application not found." });
    }

    if (application.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: `Application has already been ${application.status}.`,
      });
    }

    const updateResult = await updateSellerApplicationDecisionInDB(id, {
      status,
      reviewedBy: req.user.id,
      rejectionReason: status === "rejected" ? rejectionReason : "",
    });

    if (updateResult.modifiedCount === 0) {
      return res.status(409).json({
        success: false,
        message: "Application was already processed.",
      });
    }

    const applicant = await findUserByIdFromDB(application.userId);
    if (applicant) {
      if (status === "approved") {
        await updateUserByIdInDB(application.userId, {
          role: "seller",
          sellerStatus: "approved",
          businessName: application.businessName || applicant.businessName || "",
          businessDescription:
            application.businessDescription ||
            applicant.businessDescription ||
            "",
        });
      } else {
        // Keep existing buyer as 'user', or mark registered seller as rejected
        const nextRole = applicant.role === "seller" ? "seller" : "user";
        await updateUserByIdInDB(application.userId, {
          role: nextRole,
          sellerStatus: "rejected",
        });
      }

      await createNotificationInDB({
        userId: application.userId,
        type: status === "approved" ? "seller_approved" : "seller_rejected",
        title:
          status === "approved"
            ? "Seller Application Approved!"
            : "Seller Application Rejected",
        message:
          status === "approved"
            ? `Congratulations! "${application.businessName}" is now an approved seller on BechaKena.com.`
            : `Your seller application for "${application.businessName}" was rejected.${rejectionReason ? ` Reason: ${rejectionReason}` : ""}`,
        link:
          status === "approved"
            ? "/dashboard/seller"
            : "/dashboard/user/become-seller",
      });

      await sendSellerApplicationDecisionEmail({
        to: applicant.email,
        userName: applicant.name,
        businessName: application.businessName,
        status,
      });
    }

    const updatedApp = await findSellerApplicationByIdFromDB(id);
    return res.status(200).json({
      success: true,
      message: `Seller application ${status}.`,
      application: updatedApp,
    });
  } catch (error) {
    console.error("Error deciding seller application:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to process seller application.",
    });
  }
}
