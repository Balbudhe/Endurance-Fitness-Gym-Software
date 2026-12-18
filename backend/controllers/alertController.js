const asyncHandler = require('../utils/asyncHandler');
const { expiryFilter, daysUntilExpiry } = require('../services/membershipService');
const {
  isSmtpConfigured,
  safeSendMembershipReminderEmail,
} = require('../services/emailService');
const toPlain = (doc) => {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (obj._id != null && obj.id == null) obj.id = String(obj._id);
  return obj;
};

const AUDIENCES = {
  ending_soon: {
    key: 'ending_soon',
    label: 'Plans ending soon',
    description: 'Memberships expiring in the next 7 days',
  },
  expired: {
    key: 'expired',
    label: 'Expired members',
    description: 'Membership already lapsed',
  },
  active: {
    key: 'active',
    label: 'All active members',
    description: 'Members with a valid membership',
  },
  all_pickable: {
    key: 'all_pickable',
    label: 'Pick members',
    description: 'Choose specific members manually',
  },
};

const TEMPLATES = {
  renewal_reminder: {
    key: 'renewal_reminder',
    label: 'Renewal reminder',
    subject: 'Membership renewal reminder from {{gymName}}',
    body:
      'Hi {{memberName}},\n\n' +
      'Your membership at {{gymName}} ends on {{expiryDate}}.\n\n' +
      'Please renew soon so you can keep training without a break.\n\n' +
      'See you at the gym,\n{{gymName}}',
    whatsappBody:
      'Hi {{memberName}} 👋\n\n' +
      'Your membership at *{{gymName}}* ends on *{{expiryDate}}* 📅\n\n' +
      'Please renew soon so you can keep training without a break 💪\n\n' +
      'See you at the gym,\n{{gymName}}',
  },
  fee_reminder: {
    key: 'fee_reminder',
    label: 'Fee reminder',
    subject: 'Membership fee reminder from {{gymName}}',
    body:
      'Hi {{memberName}},\n\n' +
      'This is a reminder from {{gymName}} about your membership fee.\n\n' +
      'Please clear any pending dues so your access stays active.\n\n' +
      'Thank you,\n{{gymName}}',
    whatsappBody:
      'Hi {{memberName}} 👋\n\n' +
      'This is a reminder from *{{gymName}}* about your membership fee.\n\n' +
      'Please clear any pending dues so your access stays active ✅\n\n' +
      'Thank you,\n{{gymName}}',
  },
  membership_expired: {
    key: 'membership_expired',
    label: 'Membership expired',
    subject: 'Your membership at {{gymName}} has expired',
    body:
      'Hi {{memberName}},\n\n' +
      'Your membership at {{gymName}} expired on {{expiryDate}}.\n\n' +
      'Please visit us to renew so you can continue training.\n\n' +
      'Thank you,\n{{gymName}}',
    whatsappBody:
      'Hi {{memberName}} 👋\n\n' +
      'Your membership at *{{gymName}}* expired on *{{expiryDate}}*.\n\n' +
      'Please visit us to renew so you can continue training 💪\n\n' +
      'Thank you,\n{{gymName}}',
  },
  welcome_back: {
    key: 'welcome_back',
    label: 'Welcome / motivation',
    subject: 'A note from {{gymName}}',
    body:
      'Hi {{memberName}},\n\n' +
      'We miss you at {{gymName}}.\n\n' +
      'Whenever you are ready, come back and continue your fitness goals with us.\n\n' +
      'See you soon,\n{{gymName}}',
    whatsappBody:
      'Hi {{memberName}} 👋\n\n' +
      'We miss you at *{{gymName}}* 💪\n\n' +
      'Whenever you are ready, come back and continue your fitness goals with us.\n\n' +
      'See you soon,\n{{gymName}}',
  },
  gym_notice: {
    key: 'gym_notice',
    label: 'Gym notice',
    subject: 'Update from {{gymName}}',
    body:
      'Hi {{memberName}},\n\n' +
      'A quick notice from {{gymName}}:\n\n' +
      '{{customMessage}}\n\n' +
      'Thank you,\n{{gymName}}',
    whatsappBody:
      'Hi {{memberName}} 👋\n\n' +
      'A quick notice from *{{gymName}}*:\n\n' +
      '{{customMessage}}\n\n' +
      'Thank you,\n{{gymName}}',
  },
  festive_offer: {
    key: 'festive_offer',
    label: 'Offer / promotion',
    subject: 'An update from {{gymName}}',
    body:
      'Hi {{memberName}},\n\n' +
      '{{gymName}} has an update for you.\n\n' +
      '{{customMessage}}\n\n' +
      'Reply to this message or visit the gym to know more.\n\n' +
      'Thank you,\n{{gymName}}',
    whatsappBody:
      'Hi {{memberName}} 👋\n\n' +
      '*{{gymName}}* has an update for you 🎁\n\n' +
      '{{customMessage}}\n\n' +
      'Reply here or visit the gym to know more.\n\n' +
      'Thank you,\n{{gymName}}',
  },
};

const formatExpiry = (value) => {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
};

const firstNameOf = (name = '') => String(name).trim().split(/\s+/)[0] || 'there';

const personalize = (template, { memberName, firstName, gymName, expiryDate, customMessage }) => {
  const fullName = String(memberName || firstName || 'Member').trim() || 'Member';
  const shortName = firstName || firstNameOf(fullName);
  return String(template || '')
    .replace(/\{\{memberName\}\}/g, fullName)
    .replace(/\{\{fullName\}\}/g, fullName)
    .replace(/\{\{firstName\}\}/g, shortName || 'there')
    .replace(/\{\{gymName\}\}/g, gymName || 'our gym')
    .replace(/\{\{expiryDate\}\}/g, formatExpiry(expiryDate))
    .replace(/\{\{customMessage\}\}/g, customMessage || '');
};

const trainerMemberScope = (req) => {
  if (req.user?.role !== 'TRAINER' || !req.user.trainerId) return {};
  const trainerId = req.user.trainerId;
  return {
    $or: [{ assignedTrainerId: trainerId }, { createdByTrainerId: trainerId }],
  };
};

const audienceWhere = (audienceKey, branchFilter, req) => {
  const base = {
    ...branchFilter,
    ...trainerMemberScope(req),
    status: { $ne: 'inactive' },
  };
  if (audienceKey === 'ending_soon') return { ...base, ...expiryFilter('expiring', 7) };
  if (audienceKey === 'expired') return { ...base, ...expiryFilter('expired') };
  if (audienceKey === 'active') return { ...base, ...expiryFilter('active') };
  if (audienceKey === 'all_pickable') return base;
  return null;
};

const memberSelect = 'name phone email expiryDate status memberCode';

const {
  buildWhatsAppUrl,
  isWhatsAppApiConfigured,
  sendWhatsAppApiMessage,
} = require('../utils/whatsapp');

exports.listAudiences = asyncHandler(async (req, res) => {
  const keys = ['ending_soon', 'expired', 'active', 'all_pickable'];
  const counts = await Promise.all(
    keys.map((key) => req.models.Member.countDocuments(audienceWhere(key, req.branchFilter, req)))
  );
  res.json({
    items: keys.map((key, index) => ({
      ...AUDIENCES[key],
      count: counts[index],
    })),
  });
});

exports.listMembers = asyncHandler(async (req, res) => {
  const audience = String(req.query.audience || 'ending_soon');
  const where = audienceWhere(audience, req.branchFilter, req);
  if (!where) {
    return res.status(400).json({ message: 'Invalid audience' });
  }
  const members = await req.models.Member.find(where)
    .sort({ expiryDate: 1, name: 1 })
    .limit(500)
    .select(memberSelect);
  res.json({
    items: members.map((m) => ({
      ...toPlain(m),
      daysLeft: daysUntilExpiry(m.expiryDate),
    })),
  });
});

exports.listTemplates = asyncHandler(async (_req, res) => {
  res.json({
    items: Object.values(TEMPLATES).map((t) => ({
      key: t.key,
      label: t.label,
      subject: t.subject,
      bodyPreview: t.whatsappBody || t.body,
      emailPreview: t.body,
      placeholders: ['memberName', 'firstName', 'gymName', 'expiryDate', 'customMessage'],
    })),
  });
});

exports.sendAlert = asyncHandler(async (req, res) => {
  const audienceKey = String(req.body.audienceKey || '').trim();
  const templateKey = String(req.body.templateKey || '').trim();
  const customMessage = String(req.body.customMessage || '').trim();
  const channel = String(req.body.channel || 'both').trim();
  const memberIds = Array.isArray(req.body.memberIds)
    ? req.body.memberIds.map((id) => String(id)).filter(Boolean)
    : [];

  const audience = AUDIENCES[audienceKey];
  const template = TEMPLATES[templateKey];
  if (!audience) return res.status(400).json({ message: 'Invalid audience' });
  if (!template) return res.status(400).json({ message: 'Invalid template' });
  if (!['email', 'whatsapp', 'both'].includes(channel)) {
    return res.status(400).json({ message: 'Invalid send channel' });
  }

  const sendEmail = channel === 'email' || channel === 'both';
  const sendWhatsapp = channel === 'whatsapp' || channel === 'both';

  let members = [];
  if (memberIds.length) {
    members = await req.models.Member.find({
      ...req.branchFilter,
      ...trainerMemberScope(req),
      _id: { $in: memberIds },
      status: { $ne: 'inactive' },
    }).select(memberSelect);
  } else if (audienceKey !== 'all_pickable') {
    members = await req.models.Member.find(audienceWhere(audienceKey, req.branchFilter, req))
      .sort({ expiryDate: 1, name: 1 })
      .limit(500)
      .select(memberSelect);
  }

  if (!members.length) {
    return res.status(400).json({ message: 'No members selected for this alert' });
  }

  const sender = req.user.userId
    ? await req.models.User.findById(req.user.userId).select('name')
    : null;
  const gymName = req.gym?.name || 'our gym';
  const sentByUserId = sender?._id || req.user.userId || null;
  const sentByName = sender?.name || null;

  const recipients = [];
  let deliveredCount = 0;
  let failedCount = 0;

  for (const member of members) {
    const memberName = String(member.name || '').trim() || 'Member';
    const firstName = firstNameOf(memberName);
    const vars = {
      memberName,
      firstName,
      gymName,
      expiryDate: member.expiryDate,
      customMessage,
    };
    const emailText = personalize(template.body, vars);
    const emailSubject = personalize(template.subject, vars);
    const text = personalize(template.whatsappBody || template.body, vars);

    let emailSent = false;
    let smsSent = false;
    let whatsappSent = false;
    const problems = [];
    const whatsappUrl =
      sendWhatsapp && member.phone ? buildWhatsAppUrl(member.phone, text) : null;

    if (sendEmail) {
      if (!member.email) {
        problems.push('no_email');
      } else if (!isSmtpConfigured()) {
        problems.push('email_not_configured');
      } else {
        const emailResult = await safeSendMembershipReminderEmail({
          to: member.email,
          subject: emailSubject,
          text: emailText,
          gymName,
          fromName: gymName,
        });
        emailSent = !!emailResult?.sent;
        if (!emailSent) problems.push(emailResult?.reason || 'email_failed');
      }
    }

    if (sendWhatsapp) {
      if (!member.phone) {
        problems.push('no_phone');
      } else if (isWhatsAppApiConfigured()) {
        const waResult = await sendWhatsAppApiMessage({ to: member.phone, message: text });
        whatsappSent = !!waResult.sent;
        if (!whatsappSent) problems.push(waResult.reason || 'whatsapp_api_failed');
      }
    }

    const emailOk = !sendEmail || emailSent;
    const whatsappOk = !sendWhatsapp || whatsappSent || Boolean(whatsappUrl);
    const ok = emailOk && whatsappOk;
    if (ok) deliveredCount += 1;
    else failedCount += 1;

    recipients.push({
      memberId: member._id,
      name: member.name,
      phone: member.phone || null,
      email: member.email || null,
      emailSent,
      smsSent,
      whatsappSent,
      whatsappUrl,
      message: sendWhatsapp ? text : emailText,
      channel,
      ok,
      problems,
    });
  }

  const preview = personalize(
    sendWhatsapp ? template.whatsappBody || template.body : template.body,
    {
      memberName: String(members[0].name || '').trim() || 'Member',
      firstName: firstNameOf(members[0].name),
      gymName,
      expiryDate: members[0].expiryDate,
      customMessage,
    }
  );

  const campaign = await req.models.AlertCampaign.create({
    title: template.label,
    templateKey,
    audienceKey,
    audienceLabel: audience.label,
    messagePreview: preview.slice(0, 500),
    sentByUserId,
    sentByName,
    sentCount: members.length,
    deliveredCount,
    failedCount,
    recipients,
  });

  const whatsappQueue = recipients
    .filter((r) => r.whatsappUrl && !r.whatsappSent)
    .map((r) => ({
      memberId: r.memberId,
      name: r.name,
      phone: r.phone,
      message: r.message,
      whatsappUrl: r.whatsappUrl,
    }));

  res.status(201).json({
    campaign: toPlain(campaign),
    sentCount: members.length,
    deliveredCount,
    failedCount,
    emailDeliveredCount: recipients.filter((r) => r.emailSent).length,
    whatsappQueue: sendWhatsapp ? whatsappQueue : [],
    whatsappAutoSent: recipients.filter((r) => r.whatsappSent).length,
    whatsappApiConfigured: isWhatsAppApiConfigured(),
    channel,
  });
});

exports.listCampaigns = asyncHandler(async (req, res) => {
  const query =
    req.user.role === 'TRAINER' && req.user.userId
      ? { sentByUserId: req.user.userId }
      : {};
  const items = await req.models.AlertCampaign.find(query).sort({ createdAt: -1 }).limit(100);
  res.json({ items: items.map(toPlain) });
});

exports.getCampaign = asyncHandler(async (req, res) => {
  const campaign = await req.models.AlertCampaign.findById(req.params.id);
  if (!campaign) return res.status(404).json({ message: 'Campaign not found' });
  if (
    req.user.role === 'TRAINER' &&
    String(campaign.sentByUserId || '') !== String(req.user.userId || '')
  ) {
    return res.status(404).json({ message: 'Campaign not found' });
  }
  res.json({ campaign: toPlain(campaign) });
});

exports.listNotifications = asyncHandler(async (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const unreadOnly = String(req.query.unread || '') === 'true';
  const query = unreadOnly ? { readAt: null } : {};
  const [items, unreadCount] = await Promise.all([
    req.models.OwnerNotification.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('trainerId', 'name')
      .populate('branchId', 'name')
      .lean(),
    req.models.OwnerNotification.countDocuments({ readAt: null }),
  ]);
  res.json({
    items: items.map(toPlain),
    unreadCount,
  });
});

exports.markNotificationRead = asyncHandler(async (req, res) => {
  const item = await req.models.OwnerNotification.findById(req.params.id);
  if (!item) return res.status(404).json({ message: 'Notification not found' });
  if (!item.readAt) {
    item.readAt = new Date();
    await item.save();
  }
  res.json({ item: toPlain(item) });
});

exports.markAllNotificationsRead = asyncHandler(async (req, res) => {
  const result = await req.models.OwnerNotification.updateMany(
    { readAt: null },
    { $set: { readAt: new Date() } }
  );
  res.json({ ok: true, modifiedCount: result.modifiedCount || 0 });
});
