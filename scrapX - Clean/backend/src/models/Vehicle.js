import mongoose from "mongoose";

const vehicleSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "Owner", required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    registrationNumber: { type: String, required: true, trim: true, uppercase: true },
    make: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    year: { type: Number, required: true, min: 1900 },
    vehicleType: {
      type: String,
      enum: ["Car", "SUV", "Van", "Truck", "Motorcycle", "Other"],
      default: "Car"
    },
    fuelType: { type: String, enum: ["Petrol", "Diesel", "Electric", "Hybrid", "Other"], default: "Petrol" },
    condition: { type: String, enum: ["Excellent", "Good", "Fair", "Poor"], default: "Fair" }
  },
  { timestamps: true }
);

vehicleSchema.index({ registrationNumber: 1 }, { unique: true });

export default mongoose.model("Vehicle", vehicleSchema);
