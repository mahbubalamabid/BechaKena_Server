import {
  getAdminAnalyticsFromDB,
  getSellerAnalyticsFromDB,
  getBuyerAnalyticsFromDB,
} from "./model.js";

export async function getAdminAnalytics(req, res) {
  try {
    const stats = await getAdminAnalyticsFromDB();
    return res.status(200).json(stats);
  } catch (error) {
    console.error("Error computing admin analytics:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load admin analytics." });
  }
}

export async function getSellerAnalytics(req, res) {
  try {
    const stats = await getSellerAnalyticsFromDB(req.user.id);
    return res.status(200).json(stats);
  } catch (error) {
    console.error("Error computing seller analytics:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load seller analytics." });
  }
}

export async function getBuyerAnalytics(req, res) {
  try {
    const stats = await getBuyerAnalyticsFromDB(req.user.id);
    return res.status(200).json(stats);
  } catch (error) {
    console.error("Error computing buyer analytics:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load buyer analytics." });
  }
}
