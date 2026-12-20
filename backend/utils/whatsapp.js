const digitsOnly = (value = '') => String(value || '').replace(/\D/g, '');

/** Normalize to international digits without + (default India 91 for 10-digit mobiles). */
const toWhatsAppNumber = (phone, defaultCountry = '91') => {
  let digits = digitsOnly(phone);
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10) digits = `${defaultCountry}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = `${defaultCountry}${digits.slice(1)}`;
  }
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
};

const buildWhatsAppUrl = (phone, message = '') => {
  const number = toWhatsAppNumber(phone);
  if (!number) return null;
  const text = String(message || '')
    .normalize('NFC')
    .replace(/\uFFFD/g, '')
    .trim();
  if (!text) return `https://api.whatsapp.com/send?phone=${number}`;
  // URLSearchParams encodes emoji as UTF-8 percent-escapes (e.g. %F0%9F%91%8B)
  const params = new URLSearchParams();
  params.set('phone', number);
  params.set('text', text);
  return `https://api.whatsapp.com/send?${params.toString()}`;
};

const isWhatsAppApiConfigured = () =>
  Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

/**
 * Optional WhatsApp Cloud API text send.
 * Often fails for cold outreach without an approved template — callers should fall back to wa.me.
 */
const sendWhatsAppApiMessage = async ({ to, message }) => {
  if (!isWhatsAppApiConfigured()) {
    return { sent: false, reason: 'not_configured' };
  }
  const number = toWhatsAppNumber(to);
  if (!number) return { sent: false, reason: 'invalid_phone' };
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: number,
        type: 'text',
        text: { preview_url: false, body: String(message || '').slice(0, 4096) },
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        sent: false,
        reason: data?.error?.message || `whatsapp_api_${response.status}`,
      };
    }
    return { sent: true, reason: null, id: data?.messages?.[0]?.id || null };
  } catch (error) {
    return { sent: false, reason: error.message || 'whatsapp_api_failed' };
  }
};

const sendWhatsAppApiDocument = async ({ to, filePath, filename, caption }) => {
  if (!isWhatsAppApiConfigured()) {
    return { sent: false, reason: 'not_configured' };
  }
  const number = toWhatsAppNumber(to);
  if (!number) return { sent: false, reason: 'invalid_phone' };
  if (!filePath) return { sent: false, reason: 'missing_file' };

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;

  try {
    const fs = require('fs');
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', 'application/pdf');
    form.append(
      'file',
      new Blob([fs.readFileSync(filePath)], { type: 'application/pdf' }),
      filename || 'membership-bill.pdf'
    );

    const upload = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const uploaded = await upload.json().catch(() => ({}));
    if (!upload.ok || !uploaded.id) {
      return {
        sent: false,
        reason: uploaded?.error?.message || `whatsapp_media_${upload.status}`,
      };
    }

    const response = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: number,
        type: 'document',
        document: {
          id: uploaded.id,
          filename: filename || 'membership-bill.pdf',
          caption: String(caption || '').slice(0, 1024),
        },
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        sent: false,
        reason: data?.error?.message || `whatsapp_api_${response.status}`,
      };
    }
    return { sent: true, reason: null, id: data?.messages?.[0]?.id || null };
  } catch (error) {
    return { sent: false, reason: error.message || 'whatsapp_api_failed' };
  }
};

module.exports = {
  digitsOnly,
  toWhatsAppNumber,
  buildWhatsAppUrl,
  isWhatsAppApiConfigured,
  sendWhatsAppApiMessage,
  sendWhatsAppApiDocument,
};
