import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSessionSlots,
  computeTimetable,
  DEFAULT_TIMETABLE_SETTINGS,
  getSubjectSlotKey,
  getWeekDays,
  getWeekStart,
  indexSubjectsBySlot,
  isSameLocalDay,
  normalizeStudyDays,
  normalizeTimetableSettings,
  parseTimeToMinutes,
  validateTimetableSettings,
} from '../src/lib/timetable.js';

test('generates period start and end times from the configuration', () => {
  const periods = computeSessionSlots('morning', {
    startTime: '08:00',
    periodMinutes: 45,
    periodCount: 3,
    breakEvery: 2,
    breakMinutes: 10,
  }).filter((slot) => slot.type === 'period');

  assert.deepEqual(periods.map((slot) => [slot.periodNumber, slot.startTime, slot.endTime]), [
    [1, '08:00', '08:45'],
    [2, '08:45', '09:30'],
    [3, '09:40', '10:25'],
  ]);
});

test('inserts a break after every N periods but never after the final period', () => {
  const slots = computeSessionSlots('afternoon', {
    startTime: '13:00',
    periodMinutes: 45,
    periodCount: 3,
    breakEvery: 3,
    breakMinutes: 15,
  });
  assert.deepEqual(slots.map((slot) => slot.type), ['period', 'period', 'period']);
  assert.equal(slots.filter((slot) => slot.type === 'break').length, 0);
});

test('morning and afternoon schedules are independent', () => {
  const timetable = computeTimetable({
    morning: { startTime: '07:00', periodMinutes: 60, periodCount: 2, breakEvery: 1, breakMinutes: 10 },
    afternoon: { startTime: '12:30', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 5 },
  });

  assert.equal(timetable.morning[0].startTime, '07:00');
  assert.equal(timetable.afternoon[0].startTime, '12:30');
  assert.notEqual(timetable.morning[0].startTime, timetable.afternoon[0].startTime);
});

test('empty configuration generates an empty timetable', () => {
  assert.deepEqual(computeTimetable(DEFAULT_TIMETABLE_SETTINGS), { morning: [], afternoon: [] });
});

test('normalizes study days and settings', () => {
  assert.deepEqual(normalizeStudyDays([6, 1, 1, 8, 0, '3']), [1, 3, 6]);
  assert.deepEqual(normalizeTimetableSettings({
    studyDays: [2, 4],
    morning: { startTime: ' 08:00 ', periodMinutes: '45', periodCount: '2', breakEvery: '2', breakMinutes: '10' },
  }).morning, { startTime: '08:00', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 10 });
});

test('parses time values', () => {
  assert.equal(parseTimeToMinutes('09:15'), 555);
  assert.equal(parseTimeToMinutes('24:00'), null);
  assert.equal(parseTimeToMinutes('nope'), null);
});

test('validates overlapping and invalid configurations', () => {
  assert.equal(validateTimetableSettings({
    morning: { startTime: '07:00', periodMinutes: 60, periodCount: 4, breakEvery: 2, breakMinutes: 10 },
    afternoon: { startTime: '09:00', periodMinutes: 45, periodCount: 2, breakEvery: 2, breakMinutes: 5 },
  }).valid, false);

  assert.equal(validateTimetableSettings({
    morning: { startTime: '08:00', periodMinutes: 45, periodCount: 4, breakEvery: 2, breakMinutes: 10 },
    afternoon: { startTime: '13:00', periodMinutes: 45, periodCount: 3, breakEvery: 3, breakMinutes: 10 },
  }).valid, true);
});

test('indexes subjects by day, session and period', () => {
  const map = indexSubjectsBySlot([
    { dayOfWeek: 1, session: 'morning', periodNumber: 1, name: 'Math' },
    { dayOfWeek: 1, session: 'afternoon', periodNumber: 1, name: 'Art' },
  ]);
  assert.equal(map.get(getSubjectSlotKey({ dayOfWeek: 1, session: 'morning', periodNumber: 1 })).name, 'Math');
  assert.equal(map.get(getSubjectSlotKey({ dayOfWeek: 1, session: 'afternoon', periodNumber: 1 })).name, 'Art');
  assert.equal(map.get('1:morning:2'), undefined);
});

test('week helpers start on Monday and expand seven ISO days', () => {
  const start = getWeekStart(new Date(2026, 9, 10, 15));
  assert.equal(start.getDay(), 1);
  const days = getWeekDays(start);
  assert.equal(days.length, 7);
  assert.equal(days[0].value, 1);
  assert.equal(days[6].value, 7);
  assert.equal(days[0].date.getDate(), 5);
  assert.equal(days[6].date.getDate(), 11);
});

test('detects the same local day', () => {
  assert.equal(isSameLocalDay(new Date(2026, 9, 10, 1), new Date(2026, 9, 10, 23)), true);
  assert.equal(isSameLocalDay(new Date(2026, 9, 10), new Date(2026, 9, 11)), false);
});
