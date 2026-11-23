import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TASK_DURATION_MINUTES,
  expandRecurringCalendarTasks,
  getRecurringOccurrencesForTask,
  getTaskCalendarOccurrences,
} from '../src/lib/calendarUtils.js';
import { createOfflineTask } from '../src/lib/offlineQueue.js';

const USER_ID = '507f1f77bcf86cd799439011';

const makeSeries = (recurrence, overrides = {}) => ({
  _id: USER_ID,
  seriesId: USER_ID,
  title: 'Recurring',
  contentType: 'task',
  status: 'active',
  startAt: new Date('2026-03-07T09:00:00Z'),
  dueAt: new Date('2026-03-07T09:30:00Z'),
  estimatedMinutes: 30,
  timeZone: 'UTC',
  recurrence,
  recurrenceExceptions: [],
  ...overrides,
});

const daysBetween = (start, end) => {
  const days = [];
  const cursor = new Date(start);
  while (cursor <= new Date(end)) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
};

test('expands daily recurrences across daylight saving changes', () => {
  const series = makeSeries(
    { cycle: 'day', interval: 1, timeZone: 'America/New_York' },
    {
      startAt: new Date('2026-03-07T09:00:00-05:00'),
      dueAt: new Date('2026-03-07T09:30:00-05:00'),
      timeZone: 'America/New_York',
    }
  );
  const occurrences = getRecurringOccurrencesForTask(
    series,
    daysBetween('2026-03-07T12:00:00Z', '2026-03-10T12:00:00Z')
  );

  assert.deepEqual(
    occurrences.map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']
  );
  assert.equal(occurrences[0].startAt.toISOString(), '2026-03-07T14:00:00.000Z');
  assert.equal(occurrences[1].startAt.toISOString(), '2026-03-08T13:00:00.000Z');
  assert.equal(occurrences[2].recurrenceOccurrenceId, `${USER_ID}:2026-03-09`);
});

test('expands weekly multi-day rules and clamps month-end recurrences', () => {
  const weekly = makeSeries(
    { cycle: 'week', interval: 1, byWeekdays: [1, 3, 5], timeZone: 'UTC' },
    { startAt: new Date('2026-03-04T09:00:00Z') }
  );
  assert.deepEqual(
    getRecurringOccurrencesForTask(weekly, daysBetween('2026-03-02T12:00:00Z', '2026-03-15T12:00:00Z'))
      .map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-04', '2026-03-06', '2026-03-09', '2026-03-11', '2026-03-13']
  );

  const monthly = makeSeries(
    { cycle: 'month', interval: 1, byMonthDay: 31, timeZone: 'UTC' },
    { startAt: new Date('2026-01-31T09:00:00Z') }
  );
  assert.deepEqual(
    getRecurringOccurrencesForTask(monthly, daysBetween('2026-01-01T12:00:00Z', '2026-05-31T12:00:00Z'))
      .map((occurrence) => occurrence.occurrenceKey),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']
  );
});

test('honors count, end date, overrides, and default duration', () => {
  const limited = makeSeries({ cycle: 'day', interval: 1, count: 3, timeZone: 'UTC' });
  assert.equal(
    getRecurringOccurrencesForTask(limited, daysBetween('2026-03-01T12:00:00Z', '2026-04-30T12:00:00Z')).length,
    3
  );

  const ended = makeSeries({ cycle: 'day', interval: 1, endDate: '2026-03-08', timeZone: 'UTC' });
  assert.deepEqual(
    getRecurringOccurrencesForTask(ended, daysBetween('2026-03-01T12:00:00Z', '2026-04-30T12:00:00Z'))
      .map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-07', '2026-03-08']
  );

  const overridden = makeSeries({ cycle: 'day', interval: 1, timeZone: 'UTC' }, {
    estimatedMinutes: null,
    dueAt: null,
    recurrenceExceptions: [
      { occurrenceKey: '2026-03-08', cancelled: true },
      { occurrenceKey: '2026-03-09', title: 'Moved' },
    ],
  });
  const occurrences = getRecurringOccurrencesForTask(
    overridden,
    daysBetween('2026-03-07T12:00:00Z', '2026-03-10T12:00:00Z')
  );
  assert.deepEqual(
    occurrences.map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-07', '2026-03-09', '2026-03-10']
  );
  assert.equal(occurrences[1].title, 'Moved');
  assert.equal(
    occurrences[1].dueAt.getTime() - occurrences[1].startAt.getTime(),
    DEFAULT_TASK_DURATION_MINUTES * 60000
  );
});

test('keeps stable identities across range switches without duplicating inside a range', () => {
  const series = makeSeries({ cycle: 'day', interval: 1, timeZone: 'UTC' });
  const first = expandRecurringCalendarTasks([series], daysBetween('2026-03-07T12:00:00Z', '2026-03-09T12:00:00Z'));
  const second = expandRecurringCalendarTasks([series], daysBetween('2026-03-08T12:00:00Z', '2026-03-10T12:00:00Z'));

  const firstKeys = getTaskCalendarOccurrences(first).map((task) => task.calendarOccurrenceId);
  const secondKeys = getTaskCalendarOccurrences(second).map((task) => task.calendarOccurrenceId);
  assert.deepEqual(firstKeys, [
    'recurrence:2026-03-07',
    'recurrence:2026-03-08',
    'recurrence:2026-03-09',
  ]);
  assert.equal(new Set(firstKeys).size, firstKeys.length);
  assert.deepEqual(secondKeys, [
    'recurrence:2026-03-08',
    'recurrence:2026-03-09',
    'recurrence:2026-03-10',
  ]);
  assert.equal(secondKeys[0], firstKeys[1]);
});

test('offline tasks preserve recurrence metadata for sync', () => {
  const recurrence = { cycle: 'week', interval: 2, byWeekdays: [1, 4], timeZone: 'UTC' };
  const offlineTask = createOfflineTask({
    title: 'Offline recurring',
    startAt: '2026-03-07T09:00:00.000Z',
    dueAt: '2026-03-07T09:30:00.000Z',
    recurrence,
  });

  assert.deepEqual(offlineTask.recurrence, recurrence);
  assert.match(offlineTask._id, /^offline-/);
});
