// Pure helpers for the Timetable module. The same calculation is mirrored on
// the client (frontend/src/lib/timetable.js) so the UI can render slots without
// a round trip; the backend remains the source of truth for validation.

export const TIMETABLE_SESSIONS = ['morning', 'afternoon'];

export const TIMETABLE_LIMITS = {
  minPeriodMinutes: 1,
  maxPeriodMinutes: 600,
  maxPeriods: 40,
  minBreakEvery: 1,
  maxBreakEvery: 40,
  maxBreakMinutes: 600,
};

export const TIMETABLE_COLORS = [
  'violet',
  'indigo',
  'blue',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'fuchsia',
];

// Neutral defaults used only to seed the configuration form. Nothing here is
// mandatory: a session with periodCount 0 generates no periods.
export const DEFAULT_SESSION_CONFIG = {
  startTime: '',
  periodMinutes: 0,
  periodCount: 0,
  breakEvery: 2,
  breakMinutes: 0,
};

const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

export const parseTimeToMinutes = (value) => {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(TIME_PATTERN);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
};

export const formatMinutesToTime = (totalMinutes) => {
  if (!Number.isFinite(totalMinutes) || totalMinutes < 0) return '';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

const toIntegerOrZero = (value) => {
  const parsed = Math.round(Number(value));
  return Number.isFinite(parsed) ? parsed : 0;
};

export const normalizeSessionConfig = (input) => {
  const config = input && typeof input === 'object' ? input : {};
  return {
    startTime: typeof config.startTime === 'string' ? config.startTime.trim() : '',
    periodMinutes: Math.max(0, toIntegerOrZero(config.periodMinutes)),
    periodCount: Math.max(0, toIntegerOrZero(config.periodCount)),
    breakEvery: Math.max(1, toIntegerOrZero(config.breakEvery) || DEFAULT_SESSION_CONFIG.breakEvery),
    breakMinutes: Math.max(0, toIntegerOrZero(config.breakMinutes)),
  };
};

export const normalizeStudyDays = (input) => {
  if (!Array.isArray(input)) return [];
  return [...new Set(
    input
      .map((day) => Math.round(Number(day)))
      .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)
  )].sort((left, right) => left - right);
};

export const normalizeTimetableSettings = (input) => {
  const settings = input && typeof input === 'object' ? input : {};
  return {
    studyDays: normalizeStudyDays(settings.studyDays),
    morning: normalizeSessionConfig(settings.morning),
    afternoon: normalizeSessionConfig(settings.afternoon),
  };
};

// Generate the ordered period and break slots for one session. Breaks are
// inserted after every `breakEvery` periods but never after the final period.
export const computeSessionSlots = (session, input) => {
  const config = normalizeSessionConfig(input);
  if (config.periodCount <= 0) return [];

  const startMinutes = parseTimeToMinutes(config.startTime);
  if (startMinutes === null) return [];

  const slots = [];
  let cursor = startMinutes;

  for (let periodNumber = 1; periodNumber <= config.periodCount; periodNumber += 1) {
    const periodStart = cursor;
    const periodEnd = periodStart + config.periodMinutes;
    slots.push({
      type: 'period',
      session,
      periodNumber,
      startMinutes: periodStart,
      endMinutes: periodEnd,
      startTime: formatMinutesToTime(periodStart),
      endTime: formatMinutesToTime(periodEnd),
    });
    cursor = periodEnd;

    const isFinalPeriod = periodNumber === config.periodCount;
    const breakDue = config.breakEvery >= 1
      && periodNumber % config.breakEvery === 0
      && config.breakMinutes > 0;
    if (!isFinalPeriod && breakDue) {
      const breakStart = cursor;
      const breakEnd = breakStart + config.breakMinutes;
      slots.push({
        type: 'break',
        session,
        afterPeriod: periodNumber,
        startMinutes: breakStart,
        endMinutes: breakEnd,
        startTime: formatMinutesToTime(breakStart),
        endTime: formatMinutesToTime(breakEnd),
      });
      cursor = breakEnd;
    }
  }

  return slots;
};

// Morning and afternoon are computed independently: the afternoon always starts
// from its own configured start time, never from the morning's end + a lunch gap.
export const computeTimetable = (input) => {
  const settings = normalizeTimetableSettings(input);
  return {
    morning: computeSessionSlots('morning', settings.morning),
    afternoon: computeSessionSlots('afternoon', settings.afternoon),
  };
};

export const getSessionEndMinutes = (session, input) => {
  const slots = computeSessionSlots(session, input);
  if (!slots.length) return null;
  return slots[slots.length - 1].endMinutes;
};

const isIntegerInRange = (value, min, max) => (
  Number.isInteger(value) && value >= min && value <= max
);

// Validate a configuration before it is persisted. Returns every problem so the
// UI can surface a precise message instead of failing silently.
export const validateTimetableSettings = (input) => {
  const errors = [];
  const raw = input && typeof input === 'object' ? input : {};

  if (raw.studyDays !== undefined && !Array.isArray(raw.studyDays)) {
    errors.push('studyDays must be an array of weekday numbers.');
  } else if (Array.isArray(raw.studyDays)) {
    const invalid = raw.studyDays.some((day) => {
      const value = Number(day);
      return !Number.isInteger(value) || value < 1 || value > 7;
    });
    if (invalid) errors.push('Study days must be whole numbers between 1 (Monday) and 7 (Sunday).');
  }

  const settings = normalizeTimetableSettings(raw);
  const sessionEnds = {};

  for (const session of TIMETABLE_SESSIONS) {
    const rawConfig = raw[session] && typeof raw[session] === 'object' ? raw[session] : {};
    const config = settings[session];
    const label = session === 'morning' ? 'Morning' : 'Afternoon';

    // Validate the raw values so an out-of-range number is reported instead of
    // being silently clamped by the normalizer.
    const rawPeriodCount = rawConfig.periodCount === undefined ? 0 : Math.round(Number(rawConfig.periodCount));
    const rawBreakEvery = rawConfig.breakEvery === undefined
      ? DEFAULT_SESSION_CONFIG.breakEvery
      : Math.round(Number(rawConfig.breakEvery));
    const rawBreakMinutes = rawConfig.breakMinutes === undefined ? 0 : Math.round(Number(rawConfig.breakMinutes));
    const rawPeriodMinutes = rawConfig.periodMinutes === undefined ? 0 : Math.round(Number(rawConfig.periodMinutes));

    if (!Number.isInteger(rawPeriodCount) || rawPeriodCount < 0 || rawPeriodCount > TIMETABLE_LIMITS.maxPeriods) {
      errors.push(`${label} periods must be between 0 and ${TIMETABLE_LIMITS.maxPeriods}.`);
    }
    if (!isIntegerInRange(rawBreakEvery, TIMETABLE_LIMITS.minBreakEvery, TIMETABLE_LIMITS.maxBreakEvery)) {
      errors.push(`${label} break interval must be between 1 and ${TIMETABLE_LIMITS.maxBreakEvery} periods.`);
    }
    if (!isIntegerInRange(rawBreakMinutes, 0, TIMETABLE_LIMITS.maxBreakMinutes)) {
      errors.push(`${label} break duration must be between 0 and ${TIMETABLE_LIMITS.maxBreakMinutes} minutes.`);
    }

    if (rawPeriodCount <= 0) {
      sessionEnds[session] = null;
      continue;
    }

    if (parseTimeToMinutes(rawConfig.startTime) === null) {
      errors.push(`${label} start time must use the 24-hour HH:MM format.`);
      sessionEnds[session] = null;
      continue;
    }
    if (!isIntegerInRange(rawPeriodMinutes, TIMETABLE_LIMITS.minPeriodMinutes, TIMETABLE_LIMITS.maxPeriodMinutes)) {
      errors.push(`${label} period length must be between ${TIMETABLE_LIMITS.minPeriodMinutes} and ${TIMETABLE_LIMITS.maxPeriodMinutes} minutes.`);
      sessionEnds[session] = null;
      continue;
    }

    const endMinutes = getSessionEndMinutes(session, config);
    sessionEnds[session] = endMinutes;
    if (endMinutes !== null && endMinutes > 24 * 60) {
      errors.push(`${label} session cannot end after midnight.`);
    }
  }

  const morningEnd = sessionEnds.morning;
  const afternoonStart = parseTimeToMinutes(settings.afternoon.startTime);
  if (
    morningEnd !== null
    && afternoonStart !== null
    && settings.afternoon.periodCount > 0
    && afternoonStart < morningEnd
  ) {
    errors.push('Afternoon start time must not overlap the morning session.');
  }

  return { valid: errors.length === 0, errors };
};
