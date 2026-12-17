import "../config/env.js";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import Admin from "../models/Admin.js";
import User from "../models/User.js";

const secret = process.env.JWT_SECRET
  || (process.env.NODE_ENV === "production" ? null : randomBytes(32).toString("hex"));

if (!secret) {
  throw new Error("JWT_SECRET must be set in backend/.env when NODE_ENV=production.");
}

if (!process.env.JWT_SECRET) {
  console.warn("JWT_SECRET is unset; using a temporary development secret. Sessions will expire after a server restart.");
}

export function createAccessToken(user) {
  return jwt.sign({ sub: user._id.toString() }, secret, { expiresIn: "12h" });
}

export function createAdminAccessToken(username) {
  return jwt.sign({ role: "admin", username }, secret, { expiresIn: "12h" });
}

export function createAdminAccountAccessToken(admin) {
  return jwt.sign({ sub: admin._id.toString(), role: "admin" }, secret, { expiresIn: "12h" });
}

export async function requireAuth(req, res, next) {
  const [scheme, token] = (req.get("authorization") || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Sign in to continue." });
  }

  try {
    const payload = jwt.verify(token, secret);
    if (typeof payload === "object" && payload.role === "admin") {
      if (
        typeof payload.username === "string"
        && payload.username === process.env.ADMIN_USERNAME?.trim().toLowerCase()
        && process.env.ADMIN_PASSWORD
      ) {
        req.authUser = { _id: "admin", username: payload.username, role: "admin" };
        return next();
      }

      if (typeof payload.sub !== "string" || !/^[a-f\d]{24}$/i.test(payload.sub)) {
        return res.status(401).json({ message: "Your session is invalid. Sign in again." });
      }
      const admin = await Admin.findById(payload.sub).select("username email");
      if (!admin) return res.status(401).json({ message: "Your admin account is no longer available. Sign in again." });
      req.authUser = { _id: admin._id, username: admin.username, email: admin.email, role: "admin" };
      return next();
    }

    if (typeof payload !== "object" || typeof payload.sub !== "string" || !/^[a-f\d]{24}$/i.test(payload.sub)) {
      return res.status(401).json({ message: "Your session is invalid. Sign in again." });
    }

    const user = await User.findById(payload.sub).select("username");
    if (!user) return res.status(401).json({ message: "Your account is no longer available. Sign in again." });

    req.authUser = user;
    next();
  } catch (error) {
    if (["JsonWebTokenError", "TokenExpiredError", "NotBeforeError"].includes(error.name)) {
      return res.status(401).json({ message: "Your session has expired. Sign in again." });
    }
    next(error);
  }
}

export function requireAdmin(req, res, next) {
  if (req.authUser?.role !== "admin") {
    return res.status(403).json({ message: "Administrator access is required for this action." });
  }
  next();
}
