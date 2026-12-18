const { Schema } = require('mongoose');

const branchLocationSchema = new Schema(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    accuracy: { type: Number, default: null },
    address: { type: String, default: '', trim: true },
    mapsUrl: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const branchSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    branchCode: { type: String, required: true, trim: true, uppercase: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    pincode: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    location: { type: branchLocationSchema, default: null },
    geofenceMeters: { type: Number, default: 200, min: 50, max: 2000 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true }
);

branchSchema.index({ gymId: 1, branchCode: 1 }, { unique: true });

module.exports = branchSchema;
