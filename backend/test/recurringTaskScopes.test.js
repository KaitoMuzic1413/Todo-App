process.env.NODE_ENV = 'test';
process.env.MONGODB_CONNECTIONSTRING = 'mongodb://127.0.0.1:27017/kaito-test';
process.env.JWT_SECRET = 'test-jwt-secret-long-enough-for-env-validation';
process.env.OTP_SECRET = 'test-otp-secret-long-enough-for-env-validation';
process.env.FRONTEND_URL = 'http://localhost:5173';

import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Task from '../src/models/Task.js';
import Attachment from '../src/models/Attachment.js';
import User from '../src/models/User.js';
import { validateRecurrence } from '../src/utils/recurringSchedule.js';

const {
  createRecurringTask,
  deleteRecurringTask,
  updateRecurringTask,
} = await import('../src/controllers/tasksControllers.js');

const USER_ID = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const installMocks = (t, series) => {
  const saved = [];
  t.mock.method(Task.prototype, 'save', async function save() {
    saved.push(this);
    return this;
  });
  t.mock.method(Task, 'findOne', async () => series);
  t.mock.method(Task, 'countDocuments', async () => 0);
  t.mock.method(Task, 'exists', async () => null);
  t.mock.method(Attachment, 'countDocuments', async () => 0);
  t.mock.method(Attachment, 'updateMany', async () => ({ modifiedCount: 0 }));
  t.mock.method(User, 'findById', () => ({
    select: async () => ({ premium: { isPremium: false } }),
  }));
  t.mock.method(User, 'findByIdAndUpdate', async () => ({}));
  return saved;
};

const makeSeries = () => {
  const rule = validateRecurrence({ cycle: 'day', interval: 1, count: 5 }, 'UTC').recurrence;
  const seriesId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439099');
  return new Task({
    _id: seriesId,
    seriesId,
    userId: USER_ID,
    title: 'Daily standup',
    contentType: 'task',
    status: 'active',
    startAt: new Date('2026-03-07T09:00:00.000Z'),
    dueAt: new Date('2026-03-07T09:30:00.000Z'),
    estimatedMinutes: 30,
    timeZone: 'UTC',
    recurrence: rule,
    recurrenceExceptions: [],
  });
};

test('creates a recurring series with a stable series id', async (t) => {
  const saved = installMocks(t, null);
  const req = {
    user: { userId: String(USER_ID) },
    body: {
      title: 'Daily standup',
      startAt: '2026-03-07T09:00:00.000Z',
      dueAt: '2026-03-07T09:30:00.000Z',
      timeZone: 'UTC',
      recurrence: { cycle: 'day', interval: 1, count: 5 },
    },
  };
  const res = createResponse();

  await createRecurringTask(req, res);

  assert.equal(res.statusCode, 201);
  assert.equal(String(res.body.seriesId), String(res.body._id));
  assert.equal(res.body.recurrence.cycle, 'day');
  assert.equal(saved.length, 1);
});

test('updates one occurrence without changing the series rule', async (t) => {
  const series = makeSeries();
  installMocks(t, series);
  const req = {
    params: { id: String(series._id) },
    user: { userId: String(USER_ID) },
    body: {
      scope: 'single',
      occurrenceKey: '2026-03-08',
      title: 'Moved standup',
      startAt: '2026-03-08T12:00:00.000Z',
      dueAt: '2026-03-08T12:30:00.000Z',
    },
  };
  const res = createResponse();

  await updateRecurringTask(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(series.recurrence.count, 5);
  assert.equal(series.recurrenceExceptions.length, 1);
  assert.equal(series.recurrenceExceptions[0].occurrenceKey, '2026-03-08');
  assert.equal(series.recurrenceExceptions[0].title, 'Moved standup');
});

test('splits a series for this-and-following updates', async (t) => {
  const series = makeSeries();
  const saved = installMocks(t, series);
  const req = {
    params: { id: String(series._id) },
    user: { userId: String(USER_ID) },
    body: {
      scope: 'thisAndFollowing',
      occurrenceKey: '2026-03-09',
      title: 'Evening standup',
      startAt: '2026-03-09T17:00:00.000Z',
      dueAt: '2026-03-09T17:30:00.000Z',
    },
  };
  const res = createResponse();

  await updateRecurringTask(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(series.recurrence.count, 2);
  assert.equal(series.recurrence.endDate, '2026-03-08');
  assert.equal(saved.length, 2);
  assert.equal(String(res.body.seriesId), String(res.body._id));
  assert.notEqual(String(res.body._id), String(series._id));
  assert.equal(res.body.recurrence.count, 3);
  assert.equal(res.body.title, 'Evening standup');
  assert.equal(res.body.startAt.toISOString(), '2026-03-09T17:00:00.000Z');
});

test('deletes this and following by truncating the original series', async (t) => {
  const series = makeSeries();
  const saved = installMocks(t, series);
  const req = {
    params: { id: String(series._id) },
    user: { userId: String(USER_ID) },
    body: { scope: 'thisAndFollowing', occurrenceKey: '2026-03-09' },
  };
  const res = createResponse();

  await deleteRecurringTask(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(series.recurrence.count, 2);
  assert.equal(series.recurrence.endDate, '2026-03-08');
  assert.equal(series.isDeleted, false);
  assert.equal(saved.length, 1);
});

test('deletes a whole series and one occurrence with the requested scope', async (t) => {
  const series = makeSeries();
  installMocks(t, series);
  const singleReq = {
    params: { id: String(series._id) },
    user: { userId: String(USER_ID) },
    body: { scope: 'single', occurrenceKey: '2026-03-08' },
  };
  const singleRes = createResponse();
  await deleteRecurringTask(singleReq, singleRes);
  assert.equal(singleRes.statusCode, 200);
  assert.equal(series.recurrenceExceptions[0].cancelled, true);

  const wholeReq = {
    params: { id: String(series._id) },
    user: { userId: String(USER_ID) },
    body: { scope: 'whole' },
  };
  const wholeRes = createResponse();
  await deleteRecurringTask(wholeReq, wholeRes);
  assert.equal(wholeRes.statusCode, 200);
  assert.equal(series.isDeleted, true);
});
