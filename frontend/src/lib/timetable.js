// Client-side mirror of the Timetable time calculator
// (backend/src/utils/timetable.js). Keeping the pure logic here lets the UI
// render slots instantly while the backend stays the source of truth.

export const TIMETABLE_SESSIONS = ['morning', 'afternoon'];

export const WEEKDAYS = [
  { value: 1, short: 'Mon', en: 'Monday', vi: 'Thứ 2' },
  { value: 2, short: 'Tue', en: 'Tuesday', vi: 'Thứ 3' },
  { value: 3, short: 'Wed', en: 'Wednesday', vi: 'Thứ 4' },
  { value: 4, short: 'Thu', en: 'Thursday', vi: 'Thứ 5' },
  { value: 5, short: 'Fri', en: 'Friday', vi: 'Thứ 6' },
  { value: 6, short: 'Sat', en: 'Saturday', vi: 'Thứ 7' },
  { value: 7, short: 'Sun', en: 'Sunday', vi: 'Chủ nhật' },
];

export const TIMETABLE_LIMITS = {
  minPeriodMinutes: 1,
  maxPeriodMinutes: 600,
  maxPeriods: 40,
  minBreakEvery: 1,
  maxBreakEvery: 40,
  maxBreakMinutes: 600,
};

export const SUBJECT_COLORS = [
  'violet',
  'indigo',
  'blue',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'fuchsia',
];

// Literal Tailwind class strings so the JIT compiler keeps them in the build.
export const SUBJECT_COLOR_STYLES = {
  violet: { chip: 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-100', dot: 'bg-violet-500' },
  indigo: { chip: 'border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-100', dot: 'bg-indigo-500' },
  blue: { chip: 'border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-100', dot: 'bg-blue-500' },
  cyan: { chip: 'border-cyan-300 bg-cyan-50 text-cyan-900 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-100', dot: 'bg-cyan-500' },
  emerald: { chip: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-100', dot: 'bg-emerald-500' },
  amber: { chip: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100', dot: 'bg-amber-500' },
  rose: { chip: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-100', dot: 'bg-rose-500' },
  fuchsia: { chip: 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900 dark:border-fuchsia-500/40 dark:bg-fuchsia-500/15 dark:text-fuchsia-100', dot: 'bg-fuchsia-500' },
};

export const DEFAULT_SESSION_CONFIG = {
  startTime: '',
  periodMinutes: 0,
  periodCount: 0,
  breakEvery: 2,
  breakMinutes: 0,
};

export const DEFAULT_TIMETABLE_SETTINGS = {
  studyDays: [],
  morning: { ...DEFAULT_SESSION_CONFIG },
  afternoon: { ...DEFAULT_SESSION_CONFIG },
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

// Build a lookup of subjects keyed by `${dayOfWeek}:${session}:${periodNumber}`.
export const indexSubjectsBySlot = (subjects = []) => {
  const map = new Map();
  for (const subject of subjects) {
    if (!subject) continue;
    map.set(`${subject.dayOfWeek}:${subject.session}:${subject.periodNumber}`, subject);
  }
  return map;
};

export const getSubjectSlotKey = ({ dayOfWeek, session, periodNumber }) =>
  `${dayOfWeek}:${session}:${periodNumber}`;

// Return the Monday (00:00 local) of the week containing `date`.
export const getWeekStart = (date) => {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const isoDay = start.getDay() === 0 ? 7 : start.getDay();
  start.setDate(start.getDate() - (isoDay - 1));
  return start;
};

export const getWeekDays = (weekStart) => WEEKDAYS.map((day) => {
  const date = new Date(weekStart);
  date.setDate(weekStart.getDate() + (day.value - 1));
  return { ...day, date };
});

export const isSameLocalDay = (left, right) => (
  left.getFullYear() === right.getFullYear()
  && left.getMonth() === right.getMonth()
  && left.getDate() === right.getDate()
);
