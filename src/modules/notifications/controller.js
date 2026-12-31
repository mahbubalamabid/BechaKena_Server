import { isValidObjectId } from "../../utils/validators.js";
import {
  getNotificationsForUserFromDB,
  getUnreadNotificationCountFromDB,
  markNotificationReadInDB,
  markAllNotificationsReadInDB,
} from "./model.js";

export async function getMyNotifications(req, res) {
  try {
    const [notifications, unreadCount] = await Promise.all([
      getNotificationsForUserFromDB(req.user.id, 40),
      getUnreadNotificationCountFromDB(req.user.id),
    ]);
    return res.status(200).json({ notifications, unreadCount });
  } catch (error) {
    console.error("Failed to fetch notifications:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load notifications." });
  }
}

export async function markNotificationRead(req, res) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid notification ID." });
    }
    const result = await markNotificationReadInDB(id, req.user.id);
    if (result.matchedCount === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Notification not found." });
    }
    return res
      .status(200)
      .json({ success: true, message: "Notification marked as read." });
  } catch (error) {
    console.error("Failed to mark notification read:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update notification." });
  }
}

export async function markAllNotificationsRead(req, res) {
  try {
    await markAllNotificationsReadInDB(req.user.id);
    return res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
    });
  } catch (error) {
    console.error("Failed to mark all notifications read:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to update notifications." });
  }
}
