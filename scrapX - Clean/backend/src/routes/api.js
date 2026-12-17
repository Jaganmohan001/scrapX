import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import Admin from "../models/Admin.js";
import Owner from "../models/Owner.js";
import Vehicle from "../models/Vehicle.js";
import ScrapRequest from "../models/ScrapRequest.js";
import User from "../models/User.js";
import {
  createAccessToken,
  createAdminAccessToken,
  createAdminAccountAccessToken,
  requireAdmin,
  requireAuth
} from "../middleware/auth.js";
import { estimateScrapValue } from "../utils/estimate.js";

const router = Router();
const uploadDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../uploads");
const upload = multer({
  dest: uploadDirectory,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    const allowed = new Set(["application/pdf", "image/jpeg", "image/png"]);
    if (allowed.has(file.mimetype)) return callback(null, true);
    const error = new Error("Upload a PDF, JPG, or PNG document.");
    error.status = 400;
    callback(error, false);
  }
});

const populateRequest = (query) => query.populate("owner").populate("vehicle");
const isAdminUser = (req) => req.authUser?.role === "admin";
const userScopeFilter = (req) => (isAdminUser(req) ? {} : { createdBy: req.authUser._id });
const canAccessRecord = (req, record) => isAdminUser(req) || (record.createdBy && String(record.createdBy) === String(req.authUser._id));
const hasCompleteRegistration = (owner, vehicle) => {
  const hasText = (value) => typeof value === "string" && value.trim().length > 0;
  const year = Number(vehicle?.year);
  return hasText(owner?.name)
    && hasText(owner?.phone)
    && hasText(owner?.email)
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner.email.trim())
    && hasText(vehicle?.registrationNumber)
    && hasText(vehicle?.make)
    && hasText(vehicle?.model)
    && Number.isInteger(year)
    && year >= 1900
    && year <= new Date().getFullYear() + 1;
};

router.get("/health", (req, res) => res.json({
  status: "ok",
  service: "ScrapX API",
  database: mongoose.connection.readyState === 1 ? "connected" : "disconnected"
}));

router.post("/auth/register", async (req, res, next) => {
  try {
    const username = typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
    const password = req.body.password;
    if (!/^[a-z0-9._-]{3,24}$/.test(username)) {
      return res.status(400).json({ message: "Username must be 3–24 characters: letters, numbers, dot, underscore or hyphen." });
    }
    if (typeof password !== "string" || Buffer.byteLength(password, "utf8") < 8 || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ message: "Password must be at least 8 characters and no more than 72 bytes." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, passwordHash });
    res.status(201).json({
      token: createAccessToken(user),
      user: { id: user._id, username: user.username }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/login", async (req, res, next) => {
  try {
    const username = typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
    const password = req.body.password;
    if (!username || typeof password !== "string") {
      return res.status(400).json({ message: "Enter your username and password." });
    }

    const user = await User.findOne({ username }).select("+passwordHash");
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: "Username or password is incorrect." });
    }

    res.json({
      token: createAccessToken(user),
      user: { id: user._id, username: user.username }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/admin/register", async (req, res, next) => {
  try {
    const registrationCode = process.env.ADMIN_REGISTRATION_CODE;
    if (!registrationCode) {
      return res.status(503).json({ message: "Admin registration is not configured. Set ADMIN_REGISTRATION_CODE in the backend environment." });
    }

    const { username: rawUsername, email: rawEmail, password, invitationCode } = req.body;
    if (typeof invitationCode !== "string" || invitationCode.trim() !== registrationCode.trim()) {
      return res.status(401).json({ message: "The admin invitation code is incorrect." });
    }

    const username = typeof rawUsername === "string" ? rawUsername.trim().toLowerCase() : "";
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    if (!/^[a-z0-9._-]{3,24}$/.test(username)) {
      return res.status(400).json({ message: "Username must be 3–24 characters: letters, numbers, dot, underscore or hyphen." });
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }
    if (typeof password !== "string" || Buffer.byteLength(password, "utf8") < 8 || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ message: "Password must be at least 8 characters and no more than 72 bytes." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await Admin.create({ username, email, passwordHash });
    res.status(201).json({
      token: createAdminAccountAccessToken(admin),
      user: { id: admin._id, username: admin.username, email: admin.email, role: "admin" }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/admin/login", async (req, res, next) => {
  try {
    const username = typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
    const password = req.body.password;
    if (!username || typeof password !== "string") {
      return res.status(400).json({ message: "Enter your admin username and password." });
    }

    const admin = await Admin.findOne({ $or: [{ username }, { email: username }] }).select("+passwordHash");
    if (admin && await bcrypt.compare(password, admin.passwordHash)) {
      return res.json({
        token: createAdminAccountAccessToken(admin),
        user: { id: admin._id, username: admin.username, email: admin.email, role: "admin" }
      });
    }

    const configuredUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
    const configuredPassword = process.env.ADMIN_PASSWORD;
    if (configuredUsername && configuredPassword && username === configuredUsername && password === configuredPassword) {
      return res.json({
        token: createAdminAccessToken(configuredUsername),
        user: { id: "admin", username: configuredUsername, role: "admin" }
      });
    }
    if (!admin && (!configuredUsername || !configuredPassword)) {
      return res.status(503).json({ message: "Admin login is not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD in the backend environment." });
    }
    return res.status(401).json({ message: "Admin username or password is incorrect." });
  } catch (error) {
    next(error);
  }
});

router.get("/auth/me", requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.authUser._id,
      username: req.authUser.username,
      ...(req.authUser.email ? { email: req.authUser.email } : {}),
      ...(req.authUser.role === "admin" ? { role: "admin" } : {})
    }
  });
});

router.patch("/auth/password", requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({ message: "Enter your current and new password." });
    }
    if (Buffer.byteLength(newPassword, "utf8") < 8 || Buffer.byteLength(newPassword, "utf8") > 72) {
      return res.status(400).json({ message: "New password must be at least 8 characters and no more than 72 bytes." });
    }
    if (req.authUser._id === "admin") {
      return res.status(400).json({ message: "The built-in environment admin password is managed in backend/.env." });
    }

    const Model = req.authUser.role === "admin" ? Admin : User;
    const account = await Model.findById(req.authUser._id).select("+passwordHash");
    if (!account || !(await bcrypt.compare(currentPassword, account.passwordHash))) {
      return res.status(401).json({ message: "Current password is incorrect." });
    }
    account.passwordHash = await bcrypt.hash(newPassword, 12);
    await account.save();
    res.json({ message: "Password updated successfully." });
  } catch (error) {
    next(error);
  }
});

router.use(requireAuth);

router.post("/estimates", (req, res) => {
  const { year } = req.body;
  if (!Number.isInteger(Number(year)) || Number(year) < 1900 || Number(year) > new Date().getFullYear() + 1) {
    return res.status(400).json({ message: "Enter a valid vehicle year." });
  }
  res.json({ estimatedValue: estimateScrapValue(req.body), currency: "INR" });
});

router.get("/dashboard", async (req, res, next) => {
  try {
    const scope = userScopeFilter(req);
    const [requests, totalVehicles, totalRequests, activeRequests, settled] = await Promise.all([
      populateRequest(ScrapRequest.find(scope).sort({ createdAt: -1 }).limit(6)),
      Vehicle.countDocuments(scope),
      ScrapRequest.countDocuments(scope),
      ScrapRequest.countDocuments({ ...scope, status: { $nin: ["Completed", "Cancelled"] } }),
      ScrapRequest.aggregate([
        { $match: { ...scope, "settlement.settledAt": { $exists: true } } },
        { $group: { _id: null, total: { $sum: "$settlement.amount" } } }
      ])
    ]);

    res.json({
      stats: { totalVehicles, totalRequests, activeRequests, totalSettlements: settled[0]?.total || 0 },
      recentRequests: requests
    });
  } catch (error) {
    next(error);
  }
});

router.get("/vehicles", async (req, res, next) => {
  try {
    const vehicles = await Vehicle.find(userScopeFilter(req)).populate("owner").sort({ createdAt: -1 });
    res.json(vehicles);
  } catch (error) {
    next(error);
  }
});

router.post("/vehicles", async (req, res, next) => {
  try {
    const { owner: ownerInput, ...vehicleInput } = req.body;
    if (!hasCompleteRegistration(ownerInput, vehicleInput)) {
      return res.status(400).json({ message: "Owner name, email, phone, and complete vehicle details are required." });
    }
    const owner = await Owner.findOneAndUpdate(
      { email: ownerInput.email.toLowerCase() },
      ownerInput,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    const createdBy = isAdminUser(req) ? null : req.authUser._id;
    const vehicle = await Vehicle.create({ ...vehicleInput, owner: owner._id, createdBy });
    res.status(201).json(await vehicle.populate("owner"));
  } catch (error) {
    next(error);
  }
});

router.get("/requests", async (req, res, next) => {
  try {
    const filter = {
      ...userScopeFilter(req),
      ...(req.query.status ? { status: req.query.status } : {})
    };
    res.json(await populateRequest(ScrapRequest.find(filter).sort({ createdAt: -1 })));
  } catch (error) {
    next(error);
  }
});

router.post("/requests", async (req, res, next) => {
  try {
    const { owner: ownerInput, vehicle: vehicleInput, pickupAddress } = req.body;
    if (!hasCompleteRegistration(ownerInput, vehicleInput)) {
      return res.status(400).json({ message: "Owner name, email, phone, and complete vehicle details are required." });
    }
    const createdBy = isAdminUser(req) ? null : req.authUser._id;
    const owner = await Owner.findOneAndUpdate(
      { email: ownerInput.email.toLowerCase() },
      ownerInput,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    let vehicle = await Vehicle.findOne({ registrationNumber: vehicleInput.registrationNumber.toUpperCase() });
    if (vehicle) {
      if (String(vehicle.owner) !== String(owner._id)) {
        return res.status(409).json({ message: "That registration number is already registered to another owner." });
      }
      vehicle = await Vehicle.findByIdAndUpdate(vehicle._id, vehicleInput, { new: true, runValidators: true });
    } else {
      vehicle = await Vehicle.create({ ...vehicleInput, owner: owner._id, createdBy });
    }

    const record = await ScrapRequest.create({
      requestNumber: `SX-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toUpperCase()}`,
      createdBy,
      owner: owner._id,
      vehicle: vehicle._id,
      estimatedValue: estimateScrapValue(vehicleInput),
      pickupAddress: pickupAddress || owner.address,
      notifications: [{ message: "Your scrap request has been submitted." }]
    });
    res.status(201).json(await populateRequest(ScrapRequest.findById(record._id)));
  } catch (error) {
    next(error);
  }
});

router.patch("/requests/:id/status", requireAdmin, async (req, res, next) => {
  try {
    const allowed = ["Submitted", "Under review", "Inspection scheduled", "Pickup scheduled", "Picked up", "Recycling", "Completed", "Cancelled"];
    if (!allowed.includes(req.body.status)) return res.status(400).json({ message: "Choose a valid request status." });
    const record = await ScrapRequest.findByIdAndUpdate(
      req.params.id,
      { status: req.body.status, ...(req.body.pickupDate ? { pickupDate: req.body.pickupDate } : {}) },
      { new: true, runValidators: true }
    );
    if (!record) return res.status(404).json({ message: "Scrap request not found." });
    record.notifications.push({ message: `Request status updated to ${record.status}.` });
    await record.save();
    res.json(await populateRequest(ScrapRequest.findById(record._id)));
  } catch (error) {
    next(error);
  }
});

router.post("/requests/:id/inspection", requireAdmin, async (req, res, next) => {
  try {
    const record = await ScrapRequest.findById(req.params.id);
    if (!record) return res.status(404).json({ message: "Scrap request not found." });
    record.inspection = { condition: req.body.condition, notes: req.body.notes || "", inspectedAt: new Date() };
    record.status = "Under review";
    record.notifications.push({ message: "Vehicle inspection has been recorded." });
    await record.save();
    res.json(await populateRequest(ScrapRequest.findById(record._id)));
  } catch (error) {
    next(error);
  }
});

router.post("/requests/:id/schedule", requireAdmin, async (req, res, next) => {
  try {
    const { pickupDate, pickupAddress } = req.body;
    if (!pickupDate || Number.isNaN(Date.parse(pickupDate))) return res.status(400).json({ message: "Choose a valid pickup date." });
    const record = await ScrapRequest.findById(req.params.id);
    if (!record) return res.status(404).json({ message: "Scrap request not found." });
    record.pickupDate = new Date(pickupDate);
    record.pickupAddress = pickupAddress || record.pickupAddress;
    record.status = "Pickup scheduled";
    record.notifications.push({ message: `Pickup scheduled for ${new Date(pickupDate).toLocaleDateString()}.` });
    await record.save();
    res.json(await populateRequest(ScrapRequest.findById(record._id)));
  } catch (error) {
    next(error);
  }
});

router.post("/requests/:id/settlement", requireAdmin, async (req, res, next) => {
  try {
    const { amount, method } = req.body;
    if (!Number.isFinite(Number(amount)) || Number(amount) < 0 || !["Bank transfer", "Cash", "UPI"].includes(method)) {
      return res.status(400).json({ message: "Provide a valid settlement amount and payment method." });
    }
    const record = await ScrapRequest.findById(req.params.id);
    if (!record) return res.status(404).json({ message: "Scrap request not found." });
    record.settlement = { amount: Number(amount), method, settledAt: new Date() };
    record.status = "Completed";
    record.notifications.push({ message: "Settlement recorded and request completed." });
    await record.save();
    res.json(await populateRequest(ScrapRequest.findById(record._id)));
  } catch (error) {
    next(error);
  }
});

router.post("/requests/:id/documents", upload.single("document"), async (req, res, next) => {
  try {
    const record = await ScrapRequest.findById(req.params.id);
    if (!record) return res.status(404).json({ message: "Scrap request not found." });
    if (!canAccessRecord(req, record)) return res.status(403).json({ message: "You do not have permission to update this request." });
    if (!req.file) return res.status(400).json({ message: "Select a document to upload." });
    record.documents.push({ name: req.file.originalname, path: `/uploads/${req.file.filename}` });
    record.notifications.push({ message: `Document uploaded: ${req.file.originalname}.` });
    await record.save();
    res.json(await populateRequest(ScrapRequest.findById(record._id)));
  } catch (error) {
    next(error);
  }
});

router.get("/notifications", async (req, res, next) => {
  try {
    const requests = await ScrapRequest.find({ ...userScopeFilter(req), "notifications.0": { $exists: true } }).populate("vehicle").sort({ updatedAt: -1 });
    const notifications = requests.flatMap((request) => request.notifications.map((item) => ({
      id: `${request._id}-${item._id}`,
      requestId: request._id,
      notificationId: item._id,
      requestNumber: request.requestNumber,
      vehicle: request.vehicle ? `${request.vehicle.make} ${request.vehicle.model}` : "Vehicle",
      message: item.message,
      createdAt: item.createdAt,
      read: item.read
    }))).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(notifications);
  } catch (error) {
    next(error);
  }
});

router.patch("/notifications/read", async (req, res, next) => {
  try {
    await ScrapRequest.updateMany(
      { ...userScopeFilter(req), "notifications.read": false },
      { $set: { "notifications.$[].read": true } }
    );
    res.json({ message: "All notifications marked as read." });
  } catch (error) {
    next(error);
  }
});

router.patch("/notifications/:requestId/:notificationId/read", async (req, res, next) => {
  try {
    const record = await ScrapRequest.findById(req.params.requestId);
    if (!record) return res.status(404).json({ message: "Scrap request not found." });
    if (!canAccessRecord(req, record)) return res.status(403).json({ message: "You do not have permission to update this notification." });
    const item = record.notifications.id(req.params.notificationId);
    if (item && !item.read) {
      item.read = true;
      await record.save();
    }
    res.json({ message: "Notification marked as read." });
  } catch (error) {
    next(error);
  }
});

router.get("/reports", async (req, res, next) => {
  try {
    const scope = userScopeFilter(req);
    const [byStatus, byMonth, totals] = await Promise.all([
      ScrapRequest.aggregate([{ $match: scope }, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      ScrapRequest.aggregate([
        { $match: { ...scope, createdAt: { $gte: new Date(new Date().getFullYear(), 0, 1) } } },
        { $group: { _id: { $month: "$createdAt" }, requests: { $sum: 1 }, estimatedValue: { $sum: "$estimatedValue" } } },
        { $sort: { _id: 1 } }
      ]),
      ScrapRequest.aggregate([
        { $match: scope },
        { $group: { _id: null, estimatedValue: { $sum: "$estimatedValue" }, completed: { $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] } } } }
      ])
    ]);
    res.json({ byStatus, byMonth, totals: totals[0] || { estimatedValue: 0, completed: 0 } });
  } catch (error) {
    next(error);
  }
});

export default router;
