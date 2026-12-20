export const todayIsoLocal = () => {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
};

export const parseIsoDateLocal = (value) => {
  const raw = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const year = Number(raw.slice(0, 4));
  const month = Number(raw.slice(5, 7));
  const day = Number(raw.slice(8, 10));
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
};

export const validateBirthDate = (value) => {
  if (!String(value || '').trim()) return true;
  const date = parseIsoDateLocal(value);
  if (!date || date.getFullYear() < 1900) return 'Enter a correct date of birth';
  const today = parseIsoDateLocal(todayIsoLocal());
  if (today && date > today) return 'Date of birth cannot be in the future';
  return true;
};

export const validateStartDate = (value) => {
  if (!String(value || '').trim()) return 'Start date is required';
  if (!parseIsoDateLocal(value)) return 'Enter a correct start date';
  return true;
};

export const validateExpiryDate = (value, startDate) => {
  if (!String(value || '').trim()) return true;
  const expiry = parseIsoDateLocal(value);
  if (!expiry) return 'Enter a correct expiry date';
  const start = parseIsoDateLocal(startDate);
  if (start && expiry <= start) return 'Expiry date must be after the start date';
  return true;
};
