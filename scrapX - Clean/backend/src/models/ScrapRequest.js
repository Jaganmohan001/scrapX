import mongoose from "mongoose";

const scrapRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, required: true, unique: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "Owner", required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", required: true },
    status: {
      type: String,
      enum: ["Submitted", "Under review", "Inspection scheduled", "Pickup scheduled", "Picked up", "Recycling", "Completed", "Cancelled"],
      default: "Submitted"
    },
    estimatedValue: { type: Number, required: true, min: 0 },
    pickupDate: { type: Date, default: null },
    pickupAddress: { type: String, trim: true, default: "" },
    documents: [{ name: String, path: String, uploadedAt: { type: Date, default: Date.now } }],
    inspection: {
      condition: { type: String, enum: ["Excellent", "Good", "Fair", "Poor"] },
      notes: { type: String, trim: true },
      inspectedAt: Date
    },
    settlement: {
      amount: { type: Number, min: 0 },
      method: { type: String, enum: ["Bank transfer", "Cash", "UPI"] },
      settledAt: Date
    },
    notifications: [{ message: String, createdAt: { type: Date, default: Date.now }, read: { type: Boolean, default: false } }]
  },
  { timestamps: true }
);

export default mongoose.model("ScrapRequest", scrapRequestSchema);
