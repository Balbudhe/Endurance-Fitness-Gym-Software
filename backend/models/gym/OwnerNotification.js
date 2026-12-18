const { Schema } = require('mongoose');

const ownerNotificationSchema = new Schema(
  {
    type: {
      type: String,
      enum: ['trainer_left_branch', 'trainer_logout_shift'],
      required: true,
    },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    trainerId: { type: Schema.Types.ObjectId, ref: 'Trainer', default: null },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    attendanceId: { type: Schema.Types.ObjectId, ref: 'TrainerAttendance', default: null },
    meta: { type: Schema.Types.Mixed, default: {} },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

ownerNotificationSchema.index({ createdAt: -1 });
ownerNotificationSchema.index({ readAt: 1, createdAt: -1 });

module.exports = ownerNotificationSchema;
