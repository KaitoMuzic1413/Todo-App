import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countRecurringOccurrencesBefore,
  getLocalDateKey,
  getRecurringOccurrences,
  validateRecurrence,
} from '../src/utils/recurringSchedule.js';

const USER_ID = '507f1f77bcf86cd799439011';

const makeRule = (overrides = {}, timeZone = 'UTC') => {
  const result = validateRecurrence({ cycle: 'day', interval: 1, ...overrides }, timeZone);
  assert.ok(result.recurrence);
  return result.recurrence;
};

const makeSeries = (recurrence, overrides = {}) => ({
  _id: USER_ID,
  seriesId: USER_ID,
  userId: USER_ID,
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

test('validates recurrence rules and normalizes defaults', () => {
  const result = validateRecurrence({ cycle: 'WEEK', byWeekdays: [1, 1, 3] }, 'America/New_York');
  assert.deepEqual(result.recurrence, {
    cycle: 'week',
    interval: 1,
    byWeekdays: [1, 3],
    endDate: null,
    count: null,
    timeZone: 'America/New_York',
  });
  assert.match(validateRecurrence({ cycle: 'year' }).error, /day, week, or month/);
  assert.match(validateRecurrence({ cycle: 'day', interval: 0 }).error, /between 1 and 365/);
  assert.match(validateRecurrence({ cycle: 'day', count: 1001 }).error, /between 1 and 1000/);
  assert.match(validateRecurrence({ cycle: 'day', timeZone: 'Not/AZone' }).error, /IANA/);
});

test('expands daily occurrences across a daylight saving change', () => {
  const recurrence = makeRule({}, 'America/New_York');
  const series = makeSeries(recurrence, {
    startAt: new Date('2026-03-07T09:00:00-05:00'),
    dueAt: new Date('2026-03-07T09:30:00-05:00'),
    timeZone: 'America/New_York',
  });
  const occurrences = getRecurringOccurrences({
    task: series,
    startKey: '2026-03-07',
    endKey: '2026-03-10',
  });

  assert.deepEqual(
    occurrences.map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']
  );
  assert.equal(occurrences[0].startAt.toISOString(), '2026-03-07T14:00:00.000Z');
  assert.equal(occurrences[1].startAt.toISOString(), '2026-03-08T13:00:00.000Z');
  assert.equal(occurrences[2].recurrenceOccurrenceId, `${USER_ID}:2026-03-09`);
  assert.equal(countRecurringOccurrencesBefore({ task: series, occurrenceKey: '2026-03-09' }), 2);
});

test('expands weekly rules over every selected weekday', () => {
  const recurrence = makeRule({ cycle: 'week', byWeekdays: [1, 3, 5] });
  const series = makeSeries(recurrence, { startAt: new Date('2026-03-04T09:00:00Z') });
  const occurrences = getRecurringOccurrences({
    task: series,
    startKey: '2026-03-02',
    endKey: '2026-03-15',
  });

  assert.deepEqual(
    occurrences.map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-04', '2026-03-06', '2026-03-09', '2026-03-11', '2026-03-13']
  );
});

test('clamps month-end recurrence without drifting to earlier days', () => {
  const recurrence = makeRule({ cycle: 'month', byMonthDay: 31 });
  const series = makeSeries(recurrence, { startAt: new Date('2026-01-31T09:00:00Z') });
  const occurrences = getRecurringOccurrences({
    task: series,
    startKey: '2026-01-01',
    endKey: '2026-05-31',
  });

  assert.deepEqual(
    occurrences.map((occurrence) => occurrence.occurrenceKey),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']
  );
});

test('honors count, end date, cancellation, and single occurrence overrides', () => {
  const limited = makeSeries(makeRule({ count: 3 }));
  assert.deepEqual(
    getRecurringOccurrences({ task: limited, startKey: '2026-03-01', endKey: '2026-04-30' })
      .map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-07', '2026-03-08', '2026-03-09']
  );

  const ended = makeSeries(makeRule({ endDate: '2026-03-08' }));
  assert.deepEqual(
    getRecurringOccurrences({ task: ended, startKey: '2026-03-01', endKey: '2026-04-30' })
      .map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-07', '2026-03-08']
  );

  const overridden = makeSeries(makeRule(), {
    recurrenceExceptions: [
      { occurrenceKey: '2026-03-08', cancelled: true },
      {
        occurrenceKey: '2026-03-09',
        title: 'Moved',
        startAt: new Date('2026-03-09T12:00:00Z'),
        dueAt: new Date('2026-03-09T13:00:00Z'),
      },
    ],
  });
  const occurrences = getRecurringOccurrences({
    task: overridden,
    startKey: '2026-03-07',
    endKey: '2026-03-10',
  });
  assert.deepEqual(
    occurrences.map((occurrence) => occurrence.occurrenceKey),
    ['2026-03-07', '2026-03-09', '2026-03-10']
  );
  assert.equal(occurrences[1].title, 'Moved');
  assert.equal(occurrences[1].startAt.toISOString(), '2026-03-09T12:00:00.000Z');
  assert.equal(occurrences[1].recurrenceException, true);
});

test('derives stable local date keys in the series time zone', () => {
  assert.equal(
    getLocalDateKey(new Date('2026-03-08T02:30:00Z'), 'America/New_York'),
    '2026-03-07'
  );
});
