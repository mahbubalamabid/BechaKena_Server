export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Please log in first.",
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You do not have permission to perform this action.",
      });
    }
    next();
  };
}

export function verifyAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Please log in first.",
    });
  }
  if (req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Admin access is required.",
    });
  }
  next();
}

export function verifyBuyer(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Please log in first.",
    });
  }
  if (!["user", "seller", "admin"].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: "Buyer access is required.",
    });
  }
  next();
}

export function verifySeller(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Please log in first.",
    });
  }
  if (req.user.role !== "seller") {
    return res.status(403).json({
      success: false,
      message: "Seller account is required.",
    });
  }
  next();
}

export function verifyApprovedSeller(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Please log in first.",
    });
  }
  if (req.user.role !== "seller") {
    return res.status(403).json({
      success: false,
      message: "Seller account is required.",
    });
  }
  if (req.user.sellerStatus !== "approved") {
    return res.status(403).json({
      success: false,
      code: "SELLER_NOT_APPROVED",
      sellerStatus: req.user.sellerStatus || "pending",
      message:
        req.user.sellerStatus === "rejected"
          ? "Your seller application was rejected. Contact support or reapply."
          : "Your seller account is pending admin approval. You cannot publish listings yet.",
    });
  }
  next();
}
