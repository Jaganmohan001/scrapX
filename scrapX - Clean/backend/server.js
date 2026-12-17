import "./src/config/env.js";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import api from "./src/routes/api.js";
import { errorHandler, notFound } from "./src/middleware/errorHandler.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const port = Number(process.env.PORT) || 5000;
const extraOrigins = [
  process.env.RENDER_EXTERNAL_URL,
  process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : ""
].filter(Boolean);
const allowedOrigins = new Set([
  ...(process.env.CLIENT_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  ...extraOrigins
]);

app.set("trust proxy", 1);
app.use((req, res, next) => cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    try {
      const originHost = new URL(origin).host;
      const requestHost = req.get("x-forwarded-host") || req.get("host");
      if (originHost === requestHost || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
    } catch {
      return callback(null, false);
    }
    return callback(null, false);
  }
})(req, res, next));
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));
const uploadsDir = path.resolve(currentDir, "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });
app.use("/uploads", express.static(uploadsDir));
app.use("/api", api);

const frontendDist = path.resolve(currentDir, "../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/uploads")) return next();
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

app.use(notFound);
app.use(errorHandler);

const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/scrapx";

mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 })
  .then(() => {
    console.log(`Connected to MongoDB (db: ${mongoose.connection.name})`);
    app.listen(port, () => console.log(`ScrapX API listening on http://localhost:${port}`));
  })
  .catch((error) => {
    console.error("Could not connect to MongoDB. Start MongoDB or check MONGODB_URI in backend/.env.", error.message);
    process.exit(1);
  });
