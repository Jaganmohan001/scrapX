import mongoose from "mongoose";

const ownerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, trim: true, default: "" }
  },
  { timestamps: true }
);

export default mongoose.model("Owner", ownerSchema);
