const { Schema } = require('mongoose');

const alertCampaignSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    templateKey: { type: String, required: true, trim: true },
    audienceKey: { type: String, required: true, trim: true },
    audienceLabel: { type: String, required: true, trim: true },
    messagePreview: { type: String, default: '' },
    sentByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    sentByName: { type: String, default: null },
    sentCount: { type: Number, default: 0 },
    deliveredCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    recipients: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true }
);

alertCampaignSchema.index({ createdAt: -1 });

module.exports = alertCampaignSchema;
