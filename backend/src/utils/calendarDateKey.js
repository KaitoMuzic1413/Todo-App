const DATE_KEY_PATTERN = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

export const normalizeDateKey = (value) => {
  if (typeof value !== 'string') return null;

  const match = value.trim().match(DATE_KEY_PATTERN);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) return null;

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export const normalizeCalendarDateKey = normalizeDateKey;

export const getDateKeyAliases = (value) => {
  const canonical = normalizeDateKey(value);
  if (!canonical) return [];

  const [year, month, day] = canonical.split('-').map(Number);
  const months = [String(month), String(month).padStart(2, '0')];
  const days = [String(day), String(day).padStart(2, '0')];

  return [...new Set(months.flatMap((monthValue) =>
    days.map((dayValue) => `${year}-${monthValue}-${dayValue}`)
  ))];
};
