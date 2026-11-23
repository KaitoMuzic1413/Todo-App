import test from 'node:test';
import assert from 'node:assert/strict';
import TimetableSubject from '../src/models/TimetableSubject.js';
import TimetableSetting from '../src/models/TimetableSetting.js';
import {
  computeSessionSlots,
  computeTimetable,
  normalizeStudyDays,
  normalizeTimetableSettings,
  parseTimeToMinutes,
  validateTimetableSettings,
} from '../src/utils/timetable.js';

test('generates period start and end times from the configuration', () => {
  const slots = computeSessionSlots('morning', {
    startTime: '08:00',
    periodMinutes: 45,
    periodCount: 3,
    breakEvery: 2,
    breakMinutes: 10,
  });

  const periods = slots.filter((slot) => slot.type === 'period');
  assert.deepEqual(periods.map((slot) => [slot.periodNumber, slot.startTime, slot.endTime]), [
    [1, '08:00', '08:45'],
    [2, '08:45', '09:30'],
    [3, '09:40', '10:25'],
  ]);
});

test('inserts a break after every N periods but never after the final period', () => {
  const slots = computeSessionSlots('morning', {
    startTime: '07:30',
    periodMinutes: 50,
    periodCount: 4,
    breakEvery: 2,
    breakMinutes: 15,
  });

  assert.deepEqual(slots.map((slot) => slot.type), ['period', 'period', 'break', 'period', 'period']);
  const breaks = slots.filter((slot) => slot.type === 'break');
  assert.equal(breaks.length, 1);
  assert.equal(breaks[0].afterPeriod, 2);
  assert.deepEqual([breaks[0].startTime, breaks[0].endTime], ['09:10', '09:25']);
});

test('does not emit a break when the interval exceeds the period count', () => {
  const slots = computeSessionSlots('afternoon', {
    startTime: '13:00',
    periodMinutes: 45,
    periodCount: 3,
    breakEvery: 4,
    breakMinutes: 10,
  });
  assert.equal(slots.filter((slot) => slot.type === 'break').length, 0);
  assert.equal(slots.length, 3);
});

test('morning and afternoon are calculated independently without an appended lunch break', () => {
  const timetable = computeTimetable({
    morning: { startTime: '07:00', periodMinutes: 60, periodCount: 3, breakEvery: 2, breakMinutes: 10 },
    afternoon: { startTime: '12:30', periodMinutes: 45, periodCount: 2, breakEvery: 1, breakMinutes: 5 },
  });

  assert.equal(timetable.morning[0].startTime, '07:00');
  assert.equal(timetable.morning[timetable.morning.length - 1].endTime, '10:10');
  // The afternoon starts from its own configured time, not from morning end + lunch.
  assert.equal(timetable.afternoon[0].startTime, '12:30');
  assert.equal(timetable.afternoon[0].session, 'afternoon');
});

test('an empty session generates no slots', () => {
  assert.deepEqual(computeSessionSlots('morning', { periodCount: 0 }), []);
  assert.deepEqual(computeTimetable({}), { morning: [], afternoon: [] });
});

test('normalizes study days to unique sorted ISO weekday numbers', () => {
  assert.deepEqual(normalizeStudyDays([3, 1, 1, 7, '2', 9, 0, 'x']), [1, 2, 3, 7]);
  assert.deepEqual(normalizeStudyDays('not-an-array'), []);
});

test('parses and rejects time values', () => {
  assert.equal(parseTimeToMinutes('08:30'), 510);
  assert.equal(parseTimeToMinutes('7:05'), 425);
  assert.equal(parseTimeToMinutes('24:00'), null);
  assert.equal(parseTimeToMinutes('08:60'), null);
  assert.equal(parseTimeToMinutes('8h'), null);
  assert.equal(parseTimeToMinutes(null), null);
});

test('accepts a valid configuration', () => {
  const result = validateTimetableSettings({
    studyDays: [1, 2, 3, 4, 5],
    morning: { startTime: '07:00', periodMinutes: 45, periodCount: 4, breakEvery: 2, breakMinutes: 10 },
    afternoon: { startTime: '13:00', periodMinutes: 45, periodCount: 3, breakEvery: 3, breakMinutes: 10 },
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('rejects an invalid start time', () => {
  const result = validateTimetableSettings({
    morning: { startTime: '25:00', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 10 },
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /Morning start time/);
});

test('rejects an afternoon session that overlaps the morning session', () => {
  const result = validateTimetableSettings({
    morning: { startTime: '07:00', periodMinutes: 60, periodCount: 4, breakEvery: 2, breakMinutes: 10 },
    afternoon: { startTime: '10:00', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 5 },
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /must not overlap/);
});

test('rejects a session that would end after midnight', () => {
  const result = validateTimetableSettings({
    afternoon: { startTime: '22:00', periodMinutes: 60, periodCount: 4, breakEvery: 2, breakMinutes: 10 },
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /after midnight/);
});

test('rejects out-of-range period counts and break intervals', () => {
  const result = validateTimetableSettings({
    morning: { startTime: '08:00', periodMinutes: 45, periodCount: 99, breakEvery: 0, breakMinutes: -1 },
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /periods must be between/);
  assert.match(result.errors.join(' '), /break interval must be between/);
});

test('normalizes settings into the canonical shape', () => {
  assert.deepEqual(normalizeTimetableSettings({
    studyDays: [5, 1],
    morning: { startTime: ' 08:00 ', periodMinutes: '45', periodCount: '2', breakEvery: '2', breakMinutes: '10' },
  }), {
    studyDays: [1, 5],
    morning: { startTime: '08:00', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 10 },
    afternoon: { startTime: '', periodMinutes: 0, periodCount: 0, breakEvery: 2, breakMinutes: 0 },
  });
});

test('subject model enforces one subject per day/session/period slot', () => {
  const uniqueIndex = TimetableSubject.schema.indexes().find(([fields]) => (
    fields.userId === 1
    && fields.dayOfWeek === 1
    && fields.session === 1
    && fields.periodNumber === 1
  ));
  assert.ok(uniqueIndex, 'expected a compound index over the slot fields');
  assert.equal(uniqueIndex[1].unique, true);
});

test('subject model rejects invalid day, session and color values', async () => {
  const subject = new TimetableSubject({
    userId: '507f1f77bcf86cd799439011',
    dayOfWeek: 8,
    session: 'evening',
    periodNumber: 0,
    name: '',
    color: 'rainbow',
  });
  await assert.rejects(subject.validate(), (error) => (
    Boolean(error.errors.dayOfWeek)
    && Boolean(error.errors.session)
    && Boolean(error.errors.periodNumber)
    && Boolean(error.errors.name)
    && Boolean(error.errors.color)
  ));
});

test('setting model exposes a settings snapshot for the API', () => {
  const setting = new TimetableSetting({
    userId: '507f1f77bcf86cd799439011',
    studyDays: [1, 3, 5],
    morning: { startTime: '08:00', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 10 },
  });
  assert.deepEqual(setting.toSettings(), {
    studyDays: [1, 3, 5],
    morning: { startTime: '08:00', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 10 },
    afternoon: { startTime: '', periodMinutes: 0, periodCount: 0, breakEvery: 2, breakMinutes: 0 },
  });
});
