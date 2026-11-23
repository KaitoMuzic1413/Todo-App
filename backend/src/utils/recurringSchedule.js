const RECURRENCE_CYCLES = ['day', 'week', 'month'];
const MAX_RECURRENCE_INTERVAL = 365;
const MAX_RECURRENCE_COUNT = 1000;
const MAX_CANDIDATE_ITERATIONS = 20000;

const pad = (value) => String(value).padStart(2, '0');

const toPlainObject = (value) => (
  value && typeof value.toObject === 'function' ? value.toObject() : value
);

const getPartsFormatter = (timeZone) => new Intl.DateTimeFormat('en-US', {
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export const getZonedParts = (date, timeZone = 'UTC') => {
  const parts = getPartsFormatter(timeZone).formatToParts(new Date(date));
  const read = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
  const year = read('year');
  const month = read('month');
  const day = read('day');
  return {
    year,
    month,
    day,
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
  };
};

export const formatDateKey = (year, month, day) => (
  `${year}-${pad(month)}-${pad(day)}`
);

export const getLocalDateKey = (date, timeZone = 'UTC') => {
  const parts = getZonedParts(date, timeZone);
  return formatDateKey(parts.year, parts.month, parts.day);
};

export const getDateKeyParts = (key) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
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
  return { year, month, day };
};

const addDaysToParts = (parts, days) => {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
};

const addMonthsToParts = (parts, months) => {
  const monthIndex = parts.year * 12 + parts.month - 1 + months;
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, day: Math.min(parts.day, lastDay) };
};

export const getPreviousDateKey = (key) => {
  const parts = getDateKeyParts(key);
  if (!parts) return null;
  const previous = addDaysToParts(parts, -1);
  return formatDateKey(previous.year, previous.month, previous.day);
};

export const zonedPartsToDate = (parts, timeZone = 'UTC') => {
  const desiredUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour || 0,
    parts.minute || 0,
    parts.second || 0
  );
  let timestamp = desiredUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const local = getZonedParts(new Date(timestamp), timeZone);
    const localAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second
    );
    const offset = desiredUtc - localAsUtc;
    if (!offset) break;
    timestamp += offset;
  }
  return new Date(timestamp);
};

const parseEndDate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') {
    const direct = getDateKeyParts(value);
    if (direct) return formatDateKey(direct.year, direct.month, direct.day);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return formatDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

export const isValidTimeZone = (timeZone) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
};

export const validateRecurrence = (input, fallbackTimeZone = 'UTC') => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'A valid recurrence rule is required.' };
  }

  const cycle = String(input.cycle || '').toLowerCase();
  if (!RECURRENCE_CYCLES.includes(cycle)) {
    return { error: 'Recurrence cycle must be day, week, or month.' };
  }

  const interval = input.interval === undefined || input.interval === ''
    ? 1
    : Number(input.interval);
  if (!Number.isInteger(interval) || interval < 1 || interval > MAX_RECURRENCE_INTERVAL) {
    return { error: `Recurrence interval must be between 1 and ${MAX_RECURRENCE_INTERVAL}.` };
  }

  const timeZone = String(input.timeZone || fallbackTimeZone || 'UTC').trim() || 'UTC';
  if (!isValidTimeZone(timeZone)) {
    return { error: 'timeZone must be a valid IANA time zone.' };
  }

  const endDate = parseEndDate(input.endDate);
  if (endDate === undefined) return { error: 'Recurrence endDate must be a valid date.' };

  let count = null;
  if (input.count !== null && input.count !== undefined && input.count !== '') {
    count = Number(input.count);
    if (!Number.isInteger(count) || count < 1 || count > MAX_RECURRENCE_COUNT) {
      return { error: `Recurrence count must be between 1 and ${MAX_RECURRENCE_COUNT}.` };
    }
  }

  const byWeekdays = input.byWeekdays === undefined || input.byWeekdays === null
    ? []
    : input.byWeekdays;
  if (!Array.isArray(byWeekdays) || byWeekdays.some((value) => !Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 6)) {
    return { error: 'Recurrence weekdays must be numbers from 0 to 6.' };
  }
  const normalizedWeekdays = [...new Set(byWeekdays.map(Number))].sort((left, right) => left - right);
  if (cycle === 'week' && normalizedWeekdays.length > 7) {
    return { error: 'Recurrence weekdays are invalid.' };
  }

  let byMonthDay = null;
  if (input.byMonthDay !== null && input.byMonthDay !== undefined && input.byMonthDay !== '') {
    byMonthDay = Number(input.byMonthDay);
    if (!Number.isInteger(byMonthDay) || byMonthDay < 1 || byMonthDay > 31) {
      return { error: 'Recurrence month day must be between 1 and 31.' };
    }
  }

  return {
    recurrence: {
      cycle,
      interval,
      ...(cycle === 'week' && normalizedWeekdays.length ? { byWeekdays: normalizedWeekdays } : {}),
      ...(cycle === 'month' && byMonthDay ? { byMonthDay } : {}),
      endDate,
      count,
      timeZone,
    },
  };
};

const buildCandidateKeys = ({ recurrence, anchor, endKey }) => {
  const keys = [];
  const anchorKey = formatDateKey(anchor.year, anchor.month, anchor.day);
  const anchorWeekday = anchor.weekday;
  const weekStart = addDaysToParts(anchor, -anchorWeekday);
  const weekdays = recurrence.cycle === 'week'
    ? (recurrence.byWeekdays?.length ? [...recurrence.byWeekdays].sort((a, b) => a - b) : [anchorWeekday])
    : [];

  for (let step = 0; step < MAX_CANDIDATE_ITERATIONS; step += 1) {
    let candidates;
    if (recurrence.cycle === 'day') {
      candidates = [addDaysToParts(anchor, step * recurrence.interval)];
    } else if (recurrence.cycle === 'week') {
      candidates = weekdays.map((weekday) => addDaysToParts(
        weekStart,
        step * recurrence.interval * 7 + weekday
      ));
    } else {
      candidates = [addMonthsToParts(anchor, step * recurrence.interval)];
    }

    for (const candidate of candidates) {
      const key = formatDateKey(candidate.year, candidate.month, candidate.day);
      if (key < anchorKey) continue;
      keys.push({ key, dateParts: candidate });
      if (endKey && key > endKey) return keys;
    }
  }
  return keys;
};

export const getRecurringOccurrenceKeys = ({
  task,
  startKey = '',
  endKey = '',
  limit = 1000,
}) => {
  const recurrence = toPlainObject(task?.recurrence);
  const startAt = task?.startAt ? new Date(task.startAt) : null;
  if (!recurrence || !startAt || Number.isNaN(startAt.getTime())) return [];

  const timeZone = recurrence.timeZone || task?.timeZone || 'UTC';
  const anchor = getZonedParts(startAt, timeZone);
  const anchorTime = { hour: anchor.hour, minute: anchor.minute, second: anchor.second };
  const candidates = buildCandidateKeys({ recurrence, anchor, endKey });
  const occurrences = [];
  let index = 0;

  for (const candidate of candidates) {
    index += 1;
    if (recurrence.count && index > recurrence.count) break;
    if (recurrence.endDate && candidate.key > recurrence.endDate) break;
    if (candidate.key < startKey) continue;
    if (endKey && candidate.key > endKey) break;
    occurrences.push({
      occurrenceKey: candidate.key,
      occurrenceIndex: index,
      dateParts: { ...candidate.dateParts, ...anchorTime },
    });
    if (occurrences.length >= limit) break;
  }
  return occurrences;
};

const getExceptionMap = (task) => {
  const exceptions = toPlainObject(task?.recurrenceExceptions) || [];
  return new Map(
    (Array.isArray(exceptions) ? exceptions : [])
      .filter((entry) => entry?.occurrenceKey)
      .map((entry) => [entry.occurrenceKey, entry])
  );
};

export const getRecurringOccurrences = ({
  task,
  startKey = '',
  endKey = '',
  limit = 1000,
}) => {
  const base = toPlainObject(task) || {};
  const recurrence = toPlainObject(base.recurrence);
  if (!recurrence) return [];

  const timeZone = recurrence.timeZone || base.timeZone || 'UTC';
  const durationMs = base.dueAt && base.startAt && new Date(base.dueAt) > new Date(base.startAt)
    ? new Date(base.dueAt).getTime() - new Date(base.startAt).getTime()
    : (base.estimatedMinutes ? Number(base.estimatedMinutes) * 60000 : 30 * 60000);
  const exceptions = getExceptionMap(task);
  const seriesId = String(base.seriesId || base._id || '');

  return getRecurringOccurrenceKeys({ task, startKey, endKey, limit })
    .flatMap(({ occurrenceKey, occurrenceIndex, dateParts }) => {
      const exception = exceptions.get(occurrenceKey);
      if (exception?.cancelled) return [];
      const startAt = exception?.startAt
        ? new Date(exception.startAt)
        : zonedPartsToDate(dateParts, timeZone);
      const dueAt = exception?.dueAt
        ? new Date(exception.dueAt)
        : new Date(startAt.getTime() + durationMs);
      return [{
        ...base,
        title: exception?.title ?? base.title,
        content: exception?.content ?? base.content,
        status: exception?.status ?? base.status ?? 'active',
        important: exception?.important ?? base.important ?? false,
        startAt,
        dueAt,
        estimatedMinutes: exception?.estimatedMinutes ?? base.estimatedMinutes ?? null,
        timeZone: exception?.timeZone || timeZone,
        calendarOccurrences: [],
        mergedOccurrences: undefined,
        mergedTasks: [],
        calendarOccurrenceId: `recurrence:${occurrenceKey}`,
        recurrenceOccurrenceId: `${seriesId}:${occurrenceKey}`,
        occurrenceKey,
        occurrenceIndex,
        isRecurringOccurrence: true,
        recurrenceException: Boolean(exception),
      }];
    });
};

export const countRecurringOccurrencesBefore = ({ task, occurrenceKey }) => {
  const previousKey = getPreviousDateKey(occurrenceKey);
  if (!previousKey) return 0;
  return getRecurringOccurrenceKeys({ task, endKey: previousKey, limit: MAX_RECURRENCE_COUNT })
    .length;
};

export const findRecurringOccurrence = ({ task, occurrenceKey }) => (
  getRecurringOccurrenceKeys({ task, endKey: occurrenceKey, limit: MAX_RECURRENCE_COUNT })
    .find((entry) => entry.occurrenceKey === occurrenceKey) || null
);
