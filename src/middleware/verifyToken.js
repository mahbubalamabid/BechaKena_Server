import { ObjectId } from "mongodb";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { getCollections } from "../config/db.js";

let jwksInstance;
let cachedJwksUrl;

function getAuthConfig() {
  const clientURL = (process.env.CLIENT_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const jwksUrl =
    process.env.BETTER_AUTH_JWKS_URL || `${clientURL}/api/auth/jwks`;
  const issuer = (process.env.BETTER_AUTH_ISSUER || clientURL).replace(
    /\/+$/,
    ""
  );

  if (!jwksInstance || cachedJwksUrl !== jwksUrl) {
    jwksInstance = createRemoteJWKSet(new URL(jwksUrl));
    cachedJwksUrl = jwksUrl;
  }

  return { JWKS: jwksInstance, issuer };
}

export function normalizeUserDoc(userDoc) {
  if (!userDoc) return null;

  const rawRole = typeof userDoc.role === "string" ? userDoc.role : "user";
  const role =
    rawRole === "admin" || rawRole === "seller" || rawRole === "user"
      ? rawRole
      : "user";

  const sellerStatus =
    role === "seller"
      ? ["pending", "approved", "rejected"].includes(userDoc.sellerStatus)
        ? userDoc.sellerStatus
        : "pending"
      : userDoc.sellerStatus || null;

  const isBanned = Boolean(userDoc.isBanned || userDoc.isBlocked);
  const profileImage = userDoc.profileImage || userDoc.image || "";

  return {
    id: userDoc._id.toString(),
    _id: userDoc._id,
    name: userDoc.name || "",
    email: userDoc.email || "",
    image: profileImage,
    profileImage,
    phone: userDoc.phone || "",
    address: userDoc.address || "",
    role,
    sellerStatus,
    businessName: userDoc.businessName || "",
    businessDescription: userDoc.businessDescription || "",
    isBanned,
    wishlist: Array.isArray(userDoc.wishlist)
      ? userDoc.wishlist.map((id) => String(id))
      : [],
    createdAt: userDoc.createdAt || null,
    updatedAt: userDoc.updatedAt || null,
  };
}

async function findUserByJwtPayload(usersCollection, payload) {
  const sub = payload.sub || payload.id;
  if (sub && ObjectId.isValid(sub)) {
    const byId = await usersCollection.findOne({
      $or: [{ _id: new ObjectId(sub) }, { _id: sub }],
    });
    if (byId) return byId;
  }
  if (payload.email) {
    return usersCollection.findOne({ email: payload.email });
  }
  return null;
}

export async function verifyToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ success: false, message: "Unauthorized: Missing token." });
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      return res
        .status(401)
        .json({ success: false, message: "Unauthorized: Empty token." });
    }

    const { JWKS, issuer } = getAuthConfig();
    const { payload } = await jwtVerify(token, JWKS, {
      issuer,
      audience: issuer,
    });

    const { usersCollection } = await getCollections();
    const userDoc = await findUserByJwtPayload(usersCollection, payload);

    if (!userDoc) {
      return res
        .status(401)
        .json({ success: false, message: "Unauthorized: User not found." });
    }

    const user = normalizeUserDoc(userDoc);
    if (user.isBanned) {
      return res.status(403).json({
        success: false,
        message: "Your account has been suspended or banned by an administrator.",
        code: "USER_BANNED",
      });
    }

    req.user = user;
    req.jwtPayload = payload;
    next();
  } catch (error) {
    console.error("JWT verification failed:", error.message);
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid or expired token.",
    });
  }
}

export async function optionalVerifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    req.user = null;
    return next();
  }

  try {
    const token = authHeader.split(" ")[1];
    if (!token) {
      req.user = null;
      return next();
    }

    const { JWKS, issuer } = getAuthConfig();
    const { payload } = await jwtVerify(token, JWKS, {
      issuer,
      audience: issuer,
    });
    const { usersCollection } = await getCollections();
    const userDoc = await findUserByJwtPayload(usersCollection, payload);
    const user = normalizeUserDoc(userDoc);
    req.user = user && !user.isBanned ? user : null;
  } catch {
    req.user = null;
  }
  return next();
}
