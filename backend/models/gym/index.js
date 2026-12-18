const branchSchema = require('./Branch');
const userSchema = require('./User');
const trainerSchema = require('./Trainer');
const memberSchema = require('./Member');
const membershipPlanSchema = require('./MembershipPlan');
const membershipSchema = require('./Membership');
const trainerAttendanceSchema = require('./TrainerAttendance');
const membershipPaymentSchema = require('./MembershipPayment');
const auditLogSchema = require('./AuditLog');
const alertCampaignSchema = require('./AlertCampaign');
const ownerNotificationSchema = require('./OwnerNotification');
const gymScopePlugin = require('./gymScopePlugin');

[
  branchSchema,
  userSchema,
  trainerSchema,
  memberSchema,
  membershipPlanSchema,
  membershipSchema,
  trainerAttendanceSchema,
  membershipPaymentSchema,
  auditLogSchema,
  alertCampaignSchema,
  ownerNotificationSchema,
].forEach((schema) => {
  if (!schema.__gymScopeApplied) {
    schema.plugin(gymScopePlugin);
    schema.__gymScopeApplied = true;
  }
});

const registerGymModels = (connection) => ({
  Branch: connection.models.Branch || connection.model('Branch', branchSchema),
  User: connection.models.User || connection.model('User', userSchema),
  Trainer: connection.models.Trainer || connection.model('Trainer', trainerSchema),
  Member: connection.models.Member || connection.model('Member', memberSchema),
  MembershipPlan:
    connection.models.MembershipPlan ||
    connection.model('MembershipPlan', membershipPlanSchema),
  Membership:
    connection.models.Membership || connection.model('Membership', membershipSchema),
  TrainerAttendance:
    connection.models.TrainerAttendance ||
    connection.model('TrainerAttendance', trainerAttendanceSchema),
  MembershipPayment:
    connection.models.MembershipPayment ||
    connection.model('MembershipPayment', membershipPaymentSchema),
  AuditLog: connection.models.AuditLog || connection.model('AuditLog', auditLogSchema),
  AlertCampaign:
    connection.models.AlertCampaign ||
    connection.model('AlertCampaign', alertCampaignSchema),
  OwnerNotification:
    connection.models.OwnerNotification ||
    connection.model('OwnerNotification', ownerNotificationSchema),
});

module.exports = { registerGymModels };
