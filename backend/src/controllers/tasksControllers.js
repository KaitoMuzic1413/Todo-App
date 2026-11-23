import mongoose from 'mongoose';
import Task, { TASK_TITLE_MAX_LENGTH } from '../models/Task.js';
import User from '../models/User.js';
import Attachment from '../models/Attachment.js';
import {
  buildArchivePatch,
  buildRestorePatch,
  buildTrashPatch,
  collectDescendantIds,
  DELETE_REASON,
} from '../utils/deletion.js';
import { validateTaskSchedule } from '../utils/taskSchedule.js';
import {
  getSingleUnmergedSchedule,
  replaceCalendarOccurrenceSegments,
} from '../utils/calendarOccurrences.js';
import {
  claimTaskForDeletion,
  releaseTaskDeletionClaim,
  TASK_DELETION_CLAIM_LEASE_MS,
} from '../utils/taskCleanup.js';
import GamificationEvent from '../models/GamificationEvent.js';
import { checkTaskQuota, getQuotaSnapshot } from '../utils/premium.js';
import {
  DAILY_TASK_GOAL,
  getActivityKeys,
  getGoalBonusEvents,
  getTaskCompletionIdempotencyKey,
  TASK_COMPLETION_XP,
  WEEKLY_TASK_GOAL,
} from '../utils/gamification.js';
import {
  countRecurringOccurrencesBefore,
  getDateKeyParts,
  getLocalDateKey,
  getPreviousDateKey,
  getRecurringOccurrences,
  getZonedParts,
  validateRecurrence,
} from '../utils/recurringSchedule.js';

let legacyTaskTtlIndexRemoved = false;

const getUserFilter = (req) => {
  const userId = req.user?.userId;
  if (!userId) return null;
  return { userId };
};

const getAuthenticatedUserId = (req) => req.user?.userId;

const touchUserActivity = async (userId) => {
  await User.findByIdAndUpdate(userId, { lastActiveAt: new Date() }, { returnDocument: 'after' });
};

const toPlainObject = (value) => (
  value && typeof value.toObject === 'function' ? value.toObject() : value
);

const getOccurrenceKey = (body, timeZone) => {
  const raw = body.occurrenceKey || body.recurrenceOccurrenceId || body.occurrenceId;
  if (!raw) return null;
  const key = String(raw).split(':').at(-1);
  if (getDateKeyParts(key)) return key;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : getLocalDateKey(date, timeZone);
};

const validateRecurringChanges = (body, task) => {
  const schedule = validateTaskSchedule(body, task);
  if (schedule.error) return schedule;

  const changes = {};
  if (Object.hasOwn(body, 'title')) {
    const title = String(body.title || '').trim();
    if (!title) return { error: 'Task title is required.' };
    if (title.length > TASK_TITLE_MAX_LENGTH) {
      return { error: `Task title must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.` };
    }
    changes.title = title;
  }
  if (Object.hasOwn(body, 'content')) changes.content = String(body.content || '').trim();
  if (Object.hasOwn(body, 'important')) changes.important = Boolean(body.important);
  if (Object.hasOwn(body, 'status')) {
    if (!['active', 'complete'].includes(body.status)) return { error: 'Invalid task status.' };
    changes.status = body.status;
    changes.completedAt = body.status === 'complete' ? new Date() : null;
  }

  let recurrence = null;
  if (Object.hasOwn(body, 'recurrence') && body.recurrence !== null) {
    const current = toPlainObject(task?.recurrence) || {};
    const merged = { ...current, ...body.recurrence };
    const result = validateRecurrence(merged, task?.timeZone || 'UTC');
    if (result.error) return result;
    recurrence = result.recurrence;

    const nextStartAt = schedule.updates.startAt || task?.startAt;
    if (nextStartAt) {
      const parts = getZonedParts(nextStartAt, recurrence.timeZone);
      if (recurrence.cycle === 'week' && !Object.hasOwn(body.recurrence || {}, 'byWeekdays')) {
        recurrence.byWeekdays = [parts.weekday];
      }
      if (recurrence.cycle === 'month' && !Object.hasOwn(body.recurrence || {}, 'byMonthDay')) {
        recurrence.byMonthDay = parts.day;
      }
    }
  }

  return { changes, scheduleUpdates: schedule.updates, recurrence };
};

const applyTaskChanges = (task, changes = {}, scheduleUpdates = {}) => {
  Object.assign(task, changes);
  Object.assign(task, scheduleUpdates);
  if (Object.hasOwn(scheduleUpdates, 'dueAt')) {
    task.dueEmailReminderSentFor = null;
    task.dueEmailReminderRetryAfter = null;
    task.dueNotificationSentFor = null;
  }
};

const upsertRecurrenceException = (task, occurrenceKey, patch) => {
  if (!Array.isArray(task.recurrenceExceptions)) task.recurrenceExceptions = [];
  let exception = task.recurrenceExceptions.find((entry) => entry.occurrenceKey === occurrenceKey);
  if (!exception) {
    exception = { occurrenceKey };
    task.recurrenceExceptions.push(exception);
    exception = task.recurrenceExceptions.at(-1);
  }
  Object.assign(exception, patch);
  return exception;
};

const buildSplitSeries = ({ source, occurrence, changes, scheduleUpdates, recurrence }) => {
  const sourceObject = toPlainObject(source) || {};
  const currentRecurrence = toPlainObject(source.recurrence) || {};
  const timeZone = currentRecurrence.timeZone || source.timeZone || 'UTC';
  const targetKey = occurrence.occurrenceKey;
  const usedBefore = countRecurringOccurrencesBefore({ task: source, occurrenceKey: targetKey });
  if (!usedBefore) return { error: 'The first occurrence cannot be split from earlier occurrences.' };

  const originalCount = source.recurrence?.count || null;
  const nextRecurrence = {
    ...currentRecurrence,
    ...(recurrence || {}),
    timeZone: recurrence?.timeZone || currentRecurrence.timeZone || timeZone,
  };
  if (originalCount) nextRecurrence.count = Math.max(1, originalCount - usedBefore);
  source.recurrence.count = usedBefore;
  source.recurrence.endDate = getPreviousDateKey(targetKey);

  const targetParts = getZonedParts(occurrence.startAt, timeZone);
  const recurrencePatch = recurrence || {};
  if (nextRecurrence.cycle === 'week' && !Object.hasOwn(recurrencePatch, 'byWeekdays')) {
    nextRecurrence.byWeekdays = [targetParts.weekday];
  }
  if (nextRecurrence.cycle === 'month' && !Object.hasOwn(recurrencePatch, 'byMonthDay')) {
    nextRecurrence.byMonthDay = targetParts.day;
  }

  const existingExceptions = Array.isArray(sourceObject.recurrenceExceptions)
    ? sourceObject.recurrenceExceptions
    : [];
  const seriesId = new mongoose.Types.ObjectId();
  const nextTask = new Task({
    _id: seriesId,
    seriesId,
    userId: source.userId,
    parentTaskId: source.parentTaskId || null,
    title: changes.title || source.title,
    contentType: source.contentType || 'task',
    content: changes.content !== undefined ? changes.content : source.content,
    important: changes.important !== undefined ? changes.important : source.important,
    status: changes.status || source.status || 'active',
    completedAt: null,
    createdFromCalendar: Boolean(source.createdFromCalendar),
    startAt: occurrence.startAt,
    dueAt: occurrence.dueAt,
    estimatedMinutes: occurrence.estimatedMinutes ?? source.estimatedMinutes ?? null,
    timeZone: occurrence.timeZone || timeZone,
    calendarOccurrences: [],
    recurrence: nextRecurrence,
    recurrenceExceptions: existingExceptions.filter((entry) => entry.occurrenceKey > targetKey),
  });
  source.recurrenceExceptions = existingExceptions.filter((entry) => entry.occurrenceKey < targetKey);
  applyTaskChanges(nextTask, changes, scheduleUpdates);
  return { task: nextTask };
};

const awardTaskCompletionXp = async ({ userId, taskId, timeZone = 'UTC' }) => {
  const now = new Date();
  let validatedTimeZone = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: validatedTimeZone }).format(now);
  } catch {
    validatedTimeZone = 'UTC';
  }
  const { activityDate, weekStart } = getActivityKeys(now, validatedTimeZone);
  let award;
  try {
    award = await GamificationEvent.updateOne(
      { userId, idempotencyKey: getTaskCompletionIdempotencyKey(taskId) },
      {
        $setOnInsert: {
          userId,
          taskId,
          eventType: 'taskComplete',
          idempotencyKey: getTaskCompletionIdempotencyKey(taskId),
          xp: TASK_COMPLETION_XP,
          activityDate,
          weekStart,
        },
      },
      { upsert: true }
    );
  } catch (error) {
    if (error.code === 11000) return;
    throw error;
  }

  if (!award.upsertedCount) return;

  const [dailyCompletionCount, weeklyCompletionCount] = await Promise.all([
    GamificationEvent.countDocuments({ userId, eventType: 'taskComplete', activityDate }),
    GamificationEvent.countDocuments({ userId, eventType: 'taskComplete', weekStart }),
  ]);
  const bonusEvents = getGoalBonusEvents({ dailyCompletionCount, weeklyCompletionCount, activityDate, weekStart });
  for (const bonus of bonusEvents) {
    await GamificationEvent.updateOne(
      { userId, idempotencyKey: bonus.idempotencyKey },
      { $setOnInsert: { userId, ...bonus } },
      { upsert: true }
    );
  }
};

const revokeTaskCompletionXp = async ({ userId, taskId }) => {
  const event = await GamificationEvent.findOneAndDelete({
    userId,
    idempotencyKey: getTaskCompletionIdempotencyKey(taskId),
  });
  if (!event) return;

  const [dailyCompletionCount, weeklyCompletionCount] = await Promise.all([
    GamificationEvent.countDocuments({ userId, eventType: 'taskComplete', activityDate: event.activityDate }),
    GamificationEvent.countDocuments({ userId, eventType: 'taskComplete', weekStart: event.weekStart }),
  ]);

  if (dailyCompletionCount < DAILY_TASK_GOAL) {
    await GamificationEvent.deleteOne({ userId, idempotencyKey: `dailyGoal:${event.activityDate}` });
  }
  if (weeklyCompletionCount < WEEKLY_TASK_GOAL) {
    await GamificationEvent.deleteOne({ userId, idempotencyKey: `weeklyGoal:${event.weekStart}` });
  }
};

const getTrashDateFilter = ({ start, endExclusive, period }) => {
  if (start && endExclusive) {
    const startDate = new Date(start);
    const endDate = new Date(endExclusive);
    if (Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime()) && startDate < endDate) {
      return { $gte: startDate, $lt: endDate };
    }
    return null;
  }

  if (!period || period === 'all') return null;
  const now = new Date();
  const startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayStart = new Date(startDate);
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nowExclusive = new Date(now.getTime() + 1);

  if (period === 'today') {
    return { $gte: todayStart, $lt: nowExclusive };
  }

  if (period === 'week') return { $gte: weekStart, $lt: nowExclusive };
  if (period === 'month') return { $gte: monthStart, $lt: nowExclusive };
  if (period === 'beforeMonth') return { $lt: monthStart };

  return null;
};

export const ensureTaskTtlIndexRemoved = async () => {
  if (legacyTaskTtlIndexRemoved) return;

  try {
    await Task.collection.dropIndex('deletedAt_1');
  } catch (error) {
    if (![26, 27].includes(error.code) && !['NamespaceNotFound', 'IndexNotFound'].includes(error.codeName)) throw error;
  }

  legacyTaskTtlIndexRemoved = true;
};

export const cleanupExpiredTrashTasks = async () => {
  try {
    await ensureTaskTtlIndexRemoved();

    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const expiredTasks = await Task.find({
      isDeleted: true,
      archivedAt: null,
      deletedAt: { $lte: cutoff },
    }).select('_id userId deletedReason');

    let archivedCount = 0;
    for (const task of expiredTasks) {
      const now = new Date();
      const claimed = await claimTaskForDeletion(Task, {
        taskId: task._id,
        userId: task.userId,
        now,
        deletedBefore: cutoff,
      });
      if (!claimed) continue;

      try {
        const patch = buildArchivePatch({
          reason: task.deletedReason || DELETE_REASON.MANUAL,
          at: now,
        });
        const taskIds = await getSubtreeIds({ userId: task.userId, taskId: task._id, isDeleted: true });
        await Promise.all([
          Task.updateMany(
            { _id: { $in: taskIds }, userId: task.userId, isDeleted: true, archivedAt: null },
            { $set: patch }
          ),
          Attachment.updateMany(
            { taskId: { $in: taskIds }, ownerId: task.userId, isDeleted: true, archivedAt: null },
            { $set: patch }
          ),
        ]);
        archivedCount += 1;
      } catch (error) {
        await releaseTaskDeletionClaim(Task, claimed);
        console.error(`Expired task cleanup deferred for task ${task._id}:`, error);
      }
    }

    return archivedCount;
  } catch (error) {
    console.error('Error cleanupExpiredTrashTasks:', error);
    return 0;
  }
};

export const getAllTasks = async (req, res) => {
  try {
    const userFilter = getUserFilter(req);
    const contentType = ['task', 'note', 'list'].includes(req.query.contentType)
      ? req.query.contentType
      : null;

    if (!userFilter) {
      return res.status(400).json({ message: 'userId is required.' });
    }

    await touchUserActivity(userFilter.userId);

    const typeFilter = contentType === 'task'
      ? { $or: [{ contentType: 'task' }, { contentType: { $exists: false } }] }
      : contentType
      ? { contentType }
      : {};
    const tasks = await Task.find({
      ...userFilter,
      isDeleted: false,
      ...typeFilter,
    }).sort({ lastUsedAt: -1, createdAt: -1 }).lean();
    return res.status(200).json(tasks);
  } catch (error) {
    console.error('Error getAllTasks:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const getCalendarTasks = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    const { start, endExclusive } = req.query;
    const rangeStart = new Date(start);
    const rangeEnd = new Date(endExclusive);

    if (!userId) return res.status(401).json({ message: 'Authentication required.' });
    if (!Number.isFinite(rangeStart.getTime()) || !Number.isFinite(rangeEnd.getTime()) || rangeStart >= rangeEnd) {
      return res.status(400).json({ message: 'A valid calendar range is required.' });
    }
    if (rangeEnd.getTime() - rangeStart.getTime() > 62 * 24 * 60 * 60 * 1000) {
      return res.status(400).json({ message: 'Calendar ranges cannot exceed 62 days.' });
    }

    const scheduleLookback = new Date(rangeStart.getTime() - 24 * 60 * 60 * 1000);
    const tasks = await Task.find({
      userId,
      isDeleted: false,
      $and: [
        { $or: [{ contentType: 'task' }, { contentType: { $exists: false } }] },
        {
          $or: [
            { startAt: { $gte: scheduleLookback, $lt: rangeEnd } },
            { dueAt: { $gte: rangeStart, $lt: rangeEnd } },
            {
              calendarOccurrences: {
                $elemMatch: {
                  $or: [
                    { startAt: { $gte: scheduleLookback, $lt: rangeEnd } },
                    { dueAt: { $gte: rangeStart, $lt: rangeEnd } },
                  ],
                },
              },
            },
            { startAt: null, dueAt: null },
            {
              recurrence: { $exists: true, $ne: null },
              startAt: { $lt: rangeEnd },
            },
          ],
        },
      ],
    }).sort({ startAt: 1, dueAt: 1, createdAt: -1 }).lean();

    await touchUserActivity(userId);
    return res.status(200).json(tasks);
  } catch (error) {
    console.error('Error getCalendarTasks:', error);
    return res.status(500).json({ message: 'Unable to load calendar tasks.' });
  }
};

export const getUserQuota = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) return res.status(400).json({ message: 'userId required' });

    const snapshot = await getQuotaSnapshot(userId);
    if (!snapshot) return res.status(404).json({ message: 'User not found' });

    return res.status(200).json(snapshot);
  } catch (error) {
    console.error('Error getUserQuota', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

const appendCalendarOccurrence = async (task, schedule) => {
  const { startAt, dueAt, estimatedMinutes, timeZone } = schedule;
  if ((!startAt && !dueAt) || (startAt && dueAt && dueAt <= startAt)) {
    return { error: 'A calendar occurrence must have a valid schedule.' };
  }

  task.calendarOccurrences.push({
    startAt: startAt || null,
    dueAt: dueAt || null,
    estimatedMinutes: estimatedMinutes ?? null,
    timeZone: timeZone || null,
  });
  const addedOccurrence = task.calendarOccurrences.at(-1);
  return { occurrenceId: String(addedOccurrence._id) };
};

export const createTask = async (req, res) => {
  try {
    const {
      title,
      contentType = 'task',
      content = '',
      items = [],
      important = false,
      parentTaskId = null,
      createdFromCalendar = false,
    } = req.body;
    const userId = getAuthenticatedUserId(req);

    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Task title is required.' });
    }

    if (title.trim().length > TASK_TITLE_MAX_LENGTH) {
      return res.status(400).json({ message: `Task title must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.` });
    }

    if (!userId) {
      return res.status(400).json({ message: 'userId is required.' });
    }

    if (!['task', 'note', 'list'].includes(contentType)) {
      return res.status(400).json({ message: 'Invalid content type.' });
    }

    if (contentType === 'list' && (!Array.isArray(items) || items.length === 0)) {
      return res.status(400).json({ message: 'A list needs at least one item.' });
    }

    if (contentType === 'note' && !String(content).trim()) {
      return res.status(400).json({ message: 'Note content is required.' });
    }

    const schedule = validateTaskSchedule(req.body);
    if (schedule.error) return res.status(400).json({ message: schedule.error });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (parentTaskId && !mongoose.isValidObjectId(parentTaskId)) {
      return res.status(400).json({ message: 'Invalid parent task id.' });
    }
    if (parentTaskId && (contentType !== 'task' || !(await Task.exists({
      _id: parentTaskId,
      userId,
      isDeleted: false,
      $or: [{ contentType: 'task' }, { contentType: { $exists: false } }],
    })))) {
      return res.status(404).json({ message: 'Parent task not found.' });
    }

    const trimmedTitle = title.trim();

    if (contentType === 'task') {
      const existingTask = await Task.findOne({
        userId,
        title: trimmedTitle,
        isDeleted: false,
        $or: [{ contentType: 'task' }, { contentType: { $exists: false } }],
      }).sort({ lastUsedAt: -1, createdAt: -1 });

      if (existingTask) {
        existingTask.lastUsedAt = new Date();
        let addedOccurrenceId = null;
        if (schedule.updates.startAt || schedule.updates.dueAt) {
          const scheduleUpdates = schedule.updates;
          const hasPrimarySchedule = Boolean(existingTask.startAt || existingTask.dueAt);
          const hasOccurrences = existingTask.calendarOccurrences?.length > 0;
          if (!hasPrimarySchedule && !hasOccurrences) {
            Object.assign(existingTask, scheduleUpdates);
          } else {
            const occurrenceInput = {
              startAt: scheduleUpdates.startAt ?? null,
              dueAt: scheduleUpdates.dueAt ?? null,
              estimatedMinutes: scheduleUpdates.estimatedMinutes ?? null,
              timeZone: scheduleUpdates.timeZone ?? null,
            };
            const result = await appendCalendarOccurrence(existingTask, occurrenceInput);
            if (result.error) return res.status(400).json({ message: result.error });
            addedOccurrenceId = result.occurrenceId;
          }
        }

        const reusedTask = await existingTask.save();
        await touchUserActivity(userId);
        return res.status(200).json({
          ...reusedTask.toObject(),
          reusedExistingTask: true,
          addedOccurrenceId,
        });
      }
    }

    const { snapshot, exceeded } = await checkTaskQuota(userId);
    if (exceeded) {
      return res.status(403).json({
        code: 'TASK_QUOTA_EXCEEDED',
        message: snapshot.premiumActive
          ? 'You have reached the maximum number of tasks for this plan.'
          : 'You have reached the free task limit. Upgrade to Premium to add more tasks.',
        quota: snapshot,
      });
    }

    const task = new Task({
      userId,
      parentTaskId,
      title: trimmedTitle,
      contentType,
      content: contentType === 'note' ? String(content).trim() : '',
      createdFromCalendar: contentType === 'task' && createdFromCalendar === true,
      items: contentType === 'list'
        ? items.map((item) => ({ text: String(item.text || item).trim(), completed: !!item.completed }))
        : undefined,
      status: 'active',
      completedAt: null,
      important: Boolean(important),
      ...schedule.updates,
    });

    const newTask = await task.save();
    await touchUserActivity(userId);
    return res.status(201).json(newTask);
  } catch (error) {
    console.error('Error createTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const createRecurringTask = async (req, res) => {
  try {
    const {
      title,
      content = '',
      items = [],
      important = false,
      parentTaskId = null,
      createdFromCalendar = true,
    } = req.body;
    const userId = getAuthenticatedUserId(req);
    const trimmedTitle = String(title || '').trim();

    if (!trimmedTitle) return res.status(400).json({ message: 'Task title is required.' });
    if (trimmedTitle.length > TASK_TITLE_MAX_LENGTH) {
      return res.status(400).json({ message: `Task title must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.` });
    }
    if (!userId) return res.status(400).json({ message: 'userId is required.' });

    const schedule = validateTaskSchedule(req.body);
    if (schedule.error) return res.status(400).json({ message: schedule.error });
    if (!schedule.updates.startAt) {
      return res.status(400).json({ message: 'A recurring task needs a start time.' });
    }

    const recurrenceResult = validateRecurrence(
      req.body.recurrence,
      schedule.updates.timeZone || 'UTC'
    );
    if (recurrenceResult.error) {
      return res.status(400).json({ message: recurrenceResult.error });
    }

    if (parentTaskId && !mongoose.isValidObjectId(parentTaskId)) {
      return res.status(400).json({ message: 'Invalid parent task id.' });
    }
    if (parentTaskId && !(await Task.exists({
      _id: parentTaskId,
      userId,
      isDeleted: false,
      $or: [{ contentType: 'task' }, { contentType: { $exists: false } }],
    }))) {
      return res.status(404).json({ message: 'Parent task not found.' });
    }

    const { snapshot, exceeded } = await checkTaskQuota(userId);
    if (exceeded) {
      return res.status(403).json({
        code: 'TASK_QUOTA_EXCEEDED',
        message: snapshot.premiumActive
          ? 'You have reached the maximum number of tasks for this plan.'
          : 'You have reached the free task limit. Upgrade to Premium to add more tasks.',
        quota: snapshot,
      });
    }

    const seriesId = new mongoose.Types.ObjectId();
    const task = new Task({
      _id: seriesId,
      seriesId,
      userId,
      parentTaskId,
      title: trimmedTitle,
      contentType: 'task',
      content: String(content).trim(),
      items: Array.isArray(items) && items.length
        ? items.map((item) => ({ text: String(item.text || item).trim(), completed: !!item.completed }))
        : undefined,
      status: 'active',
      completedAt: null,
      important: Boolean(important),
      createdFromCalendar: createdFromCalendar === true,
      recurrence: recurrenceResult.recurrence,
      recurrenceExceptions: [],
      ...schedule.updates,
    });

    const createdTask = await task.save();
    await touchUserActivity(userId);
    return res.status(201).json(createdTask);
  } catch (error) {
    console.error('Error createRecurringTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

// Snapshot entries for calendar-merged tasks. `null` clears the snapshot.
const sanitizeMergedTasks = (input) => {
  if (input === null) return { entries: [] };
  if (!Array.isArray(input)) return { error: 'mergedTasks must be an array.' };
  if (input.length > 100) return { error: 'mergedTasks supports up to 100 entries.' };

  const entries = [];
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') return { error: 'Invalid merged task entry.' };
    const taskId = String(entry.taskId || '');
    if (!mongoose.isValidObjectId(taskId)) return { error: 'Invalid merged task id.' };

    const parseDate = (value) => {
      if (value === null || value === undefined || value === '') return null;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? undefined : date;
    };
    const startAt = parseDate(entry.startAt);
    const dueAt = parseDate(entry.dueAt);
    if (startAt === undefined || dueAt === undefined) {
      return { error: 'Invalid merged task schedule.' };
    }

    const rawMinutes = entry.estimatedMinutes;
    const estimatedMinutes = rawMinutes === null || rawMinutes === undefined || rawMinutes === ''
      ? null
      : Number(rawMinutes);
    if (estimatedMinutes !== null
      && (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 1 || estimatedMinutes > 1440)) {
      return { error: 'Invalid merged task duration.' };
    }

    entries.push({
      taskId,
      title: String(entry.title || '').slice(0, TASK_TITLE_MAX_LENGTH),
      startAt,
      dueAt,
      estimatedMinutes,
    });
  }
  return { entries };
};

export const updateTask = async (req, res) => {
  try {
    const { title, status, completedAt, content, items } = req.body;
    const userId = getAuthenticatedUserId(req);
    if (title !== undefined && String(title).trim().length > TASK_TITLE_MAX_LENGTH) {
      return res.status(400).json({ message: `Task title must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.` });
    }
    const task = await Task.findOne({ _id: req.params.id, userId, isDeleted: false });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    if (req.body.replaceCalendarOccurrenceSegments !== undefined) {
      const replacement = req.body.replaceCalendarOccurrenceSegments;
      if (
        !replacement
        || typeof replacement !== 'object'
        || Array.isArray(replacement)
        || !Array.isArray(replacement.segments)
        || replacement.segments.length > 2
      ) {
        return res.status(400).json({ message: 'Provide up to two valid calendar segments.' });
      }

      const occurrenceId = String(replacement.occurrenceId || 'primary');
      const target = occurrenceId === 'primary'
        ? task
        : task.calendarOccurrences.id(occurrenceId);
      if (!target || (!target.startAt && !target.dueAt)) {
        return res.status(404).json({ message: 'Calendar occurrence not found.' });
      }

      const schedules = [];
      for (const segment of replacement.segments) {
        if (!segment || typeof segment !== 'object' || Array.isArray(segment)) {
          return res.status(400).json({ message: 'Each calendar segment must be an object.' });
        }
        const schedule = validateTaskSchedule(segment);
        if (schedule.error) return res.status(400).json({ message: schedule.error });
        const { startAt, dueAt } = schedule.updates;
        if (!startAt || !dueAt || dueAt <= startAt) {
          return res.status(400).json({ message: 'Each calendar segment needs a valid start and end.' });
        }
        schedules.push(schedule.updates);
      }
      if (
        schedules.length === 2
        && schedules[1].startAt <= schedules[0].dueAt
      ) {
        return res.status(400).json({ message: 'Split calendar segments must not overlap or touch.' });
      }

      if (!replaceCalendarOccurrenceSegments(task, occurrenceId, schedules)) {
        return res.status(404).json({ message: 'Calendar occurrence not found.' });
      }

      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json(updatedTask);
    }

    if (req.body.addCalendarOccurrence !== undefined) {
      const occurrenceInput = req.body.addCalendarOccurrence;
      if (!occurrenceInput || typeof occurrenceInput !== 'object' || Array.isArray(occurrenceInput)) {
        return res.status(400).json({ message: 'A valid calendar occurrence is required.' });
      }
      const occurrenceSchedule = validateTaskSchedule(occurrenceInput);
      if (occurrenceSchedule.error) return res.status(400).json({ message: occurrenceSchedule.error });
      const result = await appendCalendarOccurrence(task, occurrenceSchedule.updates);
      if (result.error) return res.status(400).json({ message: result.error });
      task.lastUsedAt = new Date();
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json({
        ...updatedTask.toObject(),
        addedOccurrenceId: result.occurrenceId,
      });
    }

    if (req.body.removeCalendarOccurrenceId) {
      const occurrence = task.calendarOccurrences.id(req.body.removeCalendarOccurrenceId);
      if (!occurrence) return res.status(404).json({ message: 'Calendar occurrence not found.' });
      occurrence.deleteOne();
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json(updatedTask);
    }

    if (req.body.mergeCalendarOccurrenceIds !== undefined) {
      const occurrenceIds = req.body.mergeCalendarOccurrenceIds;
      if (!Array.isArray(occurrenceIds) || occurrenceIds.length < 2 || occurrenceIds.length > 100) {
        return res.status(400).json({ message: 'Select at least two calendar occurrences to merge.' });
      }
      const uniqueIds = [...new Set(occurrenceIds.map(String))];
      if (uniqueIds.length !== occurrenceIds.length) {
        return res.status(400).json({ message: 'Calendar occurrences must be unique.' });
      }
      const schedule = validateTaskSchedule(req.body);
      if (schedule.error) return res.status(400).json({ message: schedule.error });
      const { startAt, dueAt, estimatedMinutes, timeZone } = schedule.updates;
      if (!startAt || !dueAt || dueAt <= startAt) {
        return res.status(400).json({ message: 'A merged occurrence needs a valid start and end time.' });
      }

      const selectedOccurrences = uniqueIds.map((occurrenceId) => {
        const source = occurrenceId === 'primary' ? task : task.calendarOccurrences.id(occurrenceId);
        if (!source || (!source.startAt && !source.dueAt)) return null;
        const nestedSnapshots = Array.isArray(source.mergedOccurrences) ? source.mergedOccurrences : [];
        return nestedSnapshots.length
          ? nestedSnapshots.map((entry) => (entry.toObject ? entry.toObject() : { ...entry }))
          : [{
              occurrenceId,
              startAt: source.startAt || null,
              dueAt: source.dueAt || null,
              estimatedMinutes: source.estimatedMinutes ?? null,
              timeZone: source.timeZone || null,
            }];
      });
      if (selectedOccurrences.some((entry) => !entry)) {
        return res.status(404).json({ message: 'One or more calendar occurrences were not found.' });
      }
      const snapshots = selectedOccurrences.flat();
      const survivorId = uniqueIds.includes('primary')
        ? 'primary'
        : uniqueIds[0];
      const mergedSchedule = {
        startAt,
        dueAt,
        estimatedMinutes: estimatedMinutes ?? Math.max(1, Math.round((dueAt - startAt) / 60000)),
        timeZone: timeZone || null,
        mergedOccurrences: snapshots,
      };

      if (survivorId === 'primary') {
        Object.assign(task, mergedSchedule);
      } else {
        const survivor = task.calendarOccurrences.id(survivorId);
        if (!survivor) return res.status(404).json({ message: 'Calendar occurrence not found.' });
        Object.assign(survivor, mergedSchedule);
      }
      for (const occurrenceId of uniqueIds) {
        if (occurrenceId !== 'primary' && occurrenceId !== survivorId) {
          task.calendarOccurrences.id(occurrenceId)?.deleteOne();
        }
      }
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json(updatedTask);
    }

    if (req.body.unmergeCalendarOccurrenceId) {
      const occurrenceId = String(req.body.unmergeCalendarOccurrenceId);
      const target = occurrenceId === 'primary' ? task : task.calendarOccurrences.id(occurrenceId);
      if (!target) return res.status(404).json({ message: 'Calendar occurrence not found.' });
      const snapshots = Array.isArray(target.mergedOccurrences) ? target.mergedOccurrences : [];
      if (!snapshots.length) return res.status(400).json({ message: 'This occurrence is not merged.' });

      const schedule = getSingleUnmergedSchedule(target);
      if (!schedule) return res.status(400).json({ message: 'The merged occurrence has no valid start time.' });
      Object.assign(target, {
        ...schedule,
        mergedOccurrences: undefined,
      });
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json(updatedTask);
    }

    if (req.body.calendarOccurrenceId) {
      const occurrenceId = String(req.body.calendarOccurrenceId);
      const occurrence = occurrenceId === 'primary' ? task : task.calendarOccurrences.id(occurrenceId);
      if (!occurrence) return res.status(404).json({ message: 'Calendar occurrence not found.' });
      const occurrenceSchedule = validateTaskSchedule(req.body, occurrence);
      if (occurrenceSchedule.error) return res.status(400).json({ message: occurrenceSchedule.error });
      Object.assign(occurrence, occurrenceSchedule.updates);
      if (req.body.clearMergedOccurrences) {
        occurrence.mergedOccurrences = [];
      }
      if (occurrenceSchedule.updates.dueAt !== undefined) {
        task.dueEmailReminderSentFor = null;
        task.dueEmailReminderRetryAfter = null;
        task.dueNotificationSentFor = null;
      }
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json({
        ...updatedTask.toObject(),
      });
    }

    const schedule = validateTaskSchedule(req.body, task);
    if (schedule.error) return res.status(400).json({ message: schedule.error });

    const normalizedItems = items !== undefined && Array.isArray(items)
      ? items.map((item) => ({ text: String(item.text || item).trim(), completed: !!item.completed }))
      : null;
    const allItemsCompleted = normalizedItems?.length > 0 && normalizedItems.every((item) => item.completed);
    const nextStatus = normalizedItems && task.contentType === 'list'
      ? (allItemsCompleted ? 'complete' : 'active')
      : status;

    let mergedTasksUpdate;
    if (Object.hasOwn(req.body, 'mergedTasks')) {
      const sanitizedMerges = sanitizeMergedTasks(req.body.mergedTasks);
      if (sanitizedMerges.error) return res.status(400).json({ message: sanitizedMerges.error });
      mergedTasksUpdate = sanitizedMerges.entries;
    }

    const nextData = {
      ...schedule.updates,
      ...(title ? { title: title.trim() } : {}),
      ...(nextStatus ? { status: nextStatus } : {}),
      ...(normalizedItems ? { items: normalizedItems } : {}),
      ...(mergedTasksUpdate !== undefined ? { mergedTasks: mergedTasksUpdate } : {}),
      ...(req.body.clearMergedOccurrences === true ? { mergedOccurrences: [] } : {}),
      ...(normalizedItems && task.contentType === 'list'
        ? { completedAt: allItemsCompleted ? new Date() : null }
        : (completedAt !== undefined ? { completedAt } : {})),
      ...(content !== undefined ? { content: String(content).trim() } : {}),
    };

    if (Object.hasOwn(schedule.updates, 'dueAt')) {
      nextData.dueEmailReminderSentFor = null;
      nextData.dueEmailReminderRetryAfter = null;
      nextData.dueNotificationSentFor = null;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, 'important')) {
      nextData.important = !!req.body.important;
    }

    if (nextStatus === 'complete' && !task.completedAt && !normalizedItems) {
      nextData.completedAt = new Date();
    }

    if (nextStatus === 'active' && !normalizedItems) {
      nextData.completedAt = null;
    }

    const updatedTask = await Task.findOneAndUpdate(
      { _id: req.params.id, userId, isDeleted: false },
      nextData,
      { returnDocument: 'after', runValidators: true }
    );
    if (!updatedTask) {
      return res.status(409).json({ message: 'The task state changed. Please try again.' });
    }
    if (nextStatus === 'complete' && task.status === 'active' && task.contentType !== 'note' && task.contentType !== 'list') {
      await revokeTaskCompletionXp({ userId, taskId: task._id });
    }
    if (nextStatus === 'complete' && task.contentType !== 'note' && task.contentType !== 'list') {
      await awardTaskCompletionXp({ userId, taskId: task._id, timeZone: req.body.timeZone || task.timeZone || 'UTC' });
    }
    if (task.status === 'complete' && nextStatus === 'active' && task.contentType !== 'note' && task.contentType !== 'list') {
      await revokeTaskCompletionXp({ userId, taskId: task._id });
    }
    await touchUserActivity(userId);
    return res.status(200).json(updatedTask);
  } catch (error) {
    console.error('Error updateTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

const getSubtreeIds = async ({ userId, taskId, isDeleted }) => {
  const records = await Task.find({ userId, isDeleted })
    .select('_id parentTaskId')
    .lean();
  return [taskId, ...collectDescendantIds(records, taskId)];
};

const adjustSubtreeXp = async ({ userId, taskIds, action }) => {
  const completed = await Task.find({
    _id: { $in: taskIds },
    userId,
    status: 'complete',
    contentType: 'task',
  }).select('_id').lean();

  await Promise.all(completed.map((task) => (
    action === 'revoke'
      ? revokeTaskCompletionXp({ userId, taskId: task._id })
      : awardTaskCompletionXp({ userId, taskId: task._id })
  )));
};

export const deleteTask = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    const existing = await Task.findOne({ _id: req.params.id, userId, isDeleted: false });
    if (!existing) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const at = new Date();
    const patch = buildTrashPatch({ reason: DELETE_REASON.MANUAL, at });
    const taskIds = await getSubtreeIds({ userId, taskId: req.params.id, isDeleted: false });
    const updated = await Task.findOneAndUpdate(
      { _id: req.params.id, userId, isDeleted: false },
      patch,
      { returnDocument: 'after' }
    );
    if (!updated) {
      return res.status(409).json({ message: 'The task state changed. Please try again.' });
    }

    await Promise.all([
      Task.updateMany({ _id: { $in: taskIds.slice(1) }, userId, isDeleted: false }, patch),
      Attachment.updateMany({ taskId: { $in: taskIds }, ownerId: userId, isDeleted: false }, patch),
      adjustSubtreeXp({ userId, taskIds, action: 'revoke' }),
    ]);

    await touchUserActivity(userId);
    return res.status(200).json({ message: 'Task moved to trash successfully', task: updated });
  } catch (error) {
    console.error('Error deleteTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const updateRecurringTask = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    const scope = String(req.body.scope || 'single');
    if (!['single', 'thisAndFollowing', 'whole'].includes(scope)) {
      return res.status(400).json({ message: 'Invalid recurrence scope.' });
    }

    const task = await Task.findOne({ _id: req.params.id, userId, isDeleted: false });
    if (!task) return res.status(404).json({ message: 'Task not found.' });
    if (!task.recurrence) return res.status(400).json({ message: 'Task is not a recurring series.' });

    const validated = validateRecurringChanges(req.body, task);
    if (validated.error) return res.status(400).json({ message: validated.error });
    const { changes, scheduleUpdates, recurrence } = validated;

    if (scope === 'whole') {
      applyTaskChanges(task, changes, scheduleUpdates);
      if (recurrence) task.recurrence = recurrence;
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json(updatedTask);
    }

    const currentRecurrence = toPlainObject(task.recurrence) || {};
    const timeZone = currentRecurrence.timeZone || task.timeZone || 'UTC';
    const occurrenceKey = getOccurrenceKey(req.body, timeZone);
    if (!occurrenceKey) {
      return res.status(400).json({ message: 'A valid occurrence is required.' });
    }
    const occurrence = getRecurringOccurrences({
      task,
      startKey: occurrenceKey,
      endKey: occurrenceKey,
      limit: 1,
    })[0];
    if (!occurrence) return res.status(404).json({ message: 'Recurring occurrence not found.' });

    if (scope === 'single') {
      const patch = { ...changes, ...scheduleUpdates };
      if (!Object.keys(patch).length) {
        return res.status(400).json({ message: 'No recurring task changes were provided.' });
      }
      upsertRecurrenceException(task, occurrenceKey, patch);
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json(updatedTask);
    }

    const { snapshot, exceeded } = await checkTaskQuota(userId);
    if (exceeded) {
      return res.status(403).json({
        code: 'TASK_QUOTA_EXCEEDED',
        message: snapshot.premiumActive
          ? 'You have reached the maximum number of tasks for this plan.'
          : 'You have reached the free task limit. Upgrade to Premium to add more tasks.',
        quota: snapshot,
      });
    }

    const split = buildSplitSeries({ source: task, occurrence, changes, scheduleUpdates, recurrence });
    if (split.error) return res.status(400).json({ message: split.error });
    await Promise.all([task.save(), split.task.save()]);
    await touchUserActivity(userId);
    return res.status(200).json(split.task);
  } catch (error) {
    console.error('Error updateRecurringTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const deleteRecurringTask = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    const scope = String(req.body.scope || 'whole');
    if (!['single', 'thisAndFollowing', 'whole'].includes(scope)) {
      return res.status(400).json({ message: 'Invalid recurrence scope.' });
    }

    const task = await Task.findOne({ _id: req.params.id, userId, isDeleted: false });
    if (!task) return res.status(404).json({ message: 'Task not found.' });
    if (!task.recurrence) return res.status(400).json({ message: 'Task is not a recurring series.' });

    if (scope === 'whole') {
      task.isDeleted = true;
      task.deletedAt = new Date();
      const deletedTask = await task.save();
      await Attachment.updateMany(
        { taskId: task._id, ownerId: userId, isDeleted: false },
        { isDeleted: true, deletedAt: new Date() }
      );
      await touchUserActivity(userId);
      return res.status(200).json({
        message: 'Recurring series moved to trash successfully',
        task: deletedTask,
      });
    }

    const currentRecurrence = toPlainObject(task.recurrence) || {};
    const timeZone = currentRecurrence.timeZone || task.timeZone || 'UTC';
    const occurrenceKey = getOccurrenceKey(req.body, timeZone);
    if (!occurrenceKey) {
      return res.status(400).json({ message: 'A valid occurrence is required.' });
    }
    const occurrence = getRecurringOccurrences({
      task,
      startKey: occurrenceKey,
      endKey: occurrenceKey,
      limit: 1,
    })[0];
    if (!occurrence) return res.status(404).json({ message: 'Recurring occurrence not found.' });

    if (scope === 'single') {
      upsertRecurrenceException(task, occurrenceKey, { cancelled: true });
      const updatedTask = await task.save();
      await touchUserActivity(userId);
      return res.status(200).json({
        message: 'Recurring occurrence cancelled',
        task: updatedTask,
      });
    }

    const usedBefore = countRecurringOccurrencesBefore({ task, occurrenceKey });
    if (!usedBefore) {
      task.isDeleted = true;
      task.deletedAt = new Date();
      await task.save();
      await Attachment.updateMany(
        { taskId: task._id, ownerId: userId, isDeleted: false },
        { isDeleted: true, deletedAt: new Date() }
      );
      await touchUserActivity(userId);
      return res.status(200).json({
        message: 'Recurring series moved to trash successfully',
        task,
      });
    }

    task.recurrence.count = usedBefore;
    task.recurrence.endDate = getPreviousDateKey(occurrenceKey);
    task.recurrenceExceptions = (task.recurrenceExceptions || [])
      .filter((entry) => entry.occurrenceKey < occurrenceKey);
    const updatedTask = await task.save();
    await touchUserActivity(userId);
    return res.status(200).json({
      message: 'Recurring occurrences cancelled',
      task: updatedTask,
    });
  } catch (error) {
    console.error('Error deleteRecurringTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const toggleTaskStatus = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    const task = await Task.findOne({ _id: req.params.id, userId, isDeleted: false });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const nextStatus = task.status === 'active' ? 'complete' : 'active';
    const updatedTask = await Task.findOneAndUpdate(
      { _id: req.params.id, userId, isDeleted: false },
      {
        status: nextStatus,
        completedAt: nextStatus === 'complete' ? new Date() : null,
      },
      { returnDocument: 'after' }
    );
    if (!updatedTask) {
      return res.status(409).json({ message: 'The task state changed. Please try again.' });
    }

    if (nextStatus === 'complete' && task.contentType !== 'note' && task.contentType !== 'list') {
      if (task.status === 'active') {
        await revokeTaskCompletionXp({ userId, taskId: task._id });
      }
      await awardTaskCompletionXp({ userId, taskId: task._id, timeZone: req.body.timeZone || task.timeZone || 'UTC' });
    } else if (nextStatus === 'active' && task.contentType !== 'note' && task.contentType !== 'list') {
      await revokeTaskCompletionXp({ userId, taskId: task._id });
    }

    await touchUserActivity(userId);
    return res.status(200).json(updatedTask);
  } catch (error) {
    console.error('Error toggleTaskStatus:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const restoreTask = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    const existing = await Task.findOne({ _id: req.params.id, userId, isDeleted: true, archivedAt: null });
    if (!existing) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const staleClaimBefore = new Date(Date.now() - TASK_DELETION_CLAIM_LEASE_MS);
    const patch = { ...buildRestorePatch(), cleanupClaimedAt: null };
    const restoredTask = await Task.findOneAndUpdate(
      {
        _id: req.params.id,
        userId,
        isDeleted: true,
        archivedAt: null,
        $or: [
          { cleanupClaimedAt: null },
          { cleanupClaimedAt: { $lte: staleClaimBefore } },
        ],
      },
      { $set: patch },
      { returnDocument: 'after' }
    );
    if (!restoredTask) {
      const stillInTrash = await Task.exists({ _id: req.params.id, userId, isDeleted: true, archivedAt: null });
      if (!stillInTrash) return res.status(404).json({ message: 'Task not found' });
      return res.status(409).json({ message: 'This task is being permanently deleted. Try again shortly.' });
    }

    const subtreeIds = await getSubtreeIds({ userId, taskId: req.params.id, isDeleted: true });
    const cascaded = await Task.find({
      _id: { $in: subtreeIds.slice(1) },
      userId,
      isDeleted: true,
      archivedAt: null,
      deletedReason: DELETE_REASON.PARENT,
    }).select('_id').lean();
    const restorableIds = cascaded.map((task) => task._id);
    const allRestoredIds = [existing._id, ...restorableIds];

    await Promise.all([
      restorableIds.length
        ? Task.updateMany(
            { _id: { $in: restorableIds }, userId, isDeleted: true, archivedAt: null },
            { $set: patch }
          )
        : Promise.resolve(),
      Attachment.updateMany(
        {
          taskId: { $in: allRestoredIds },
          ownerId: userId,
          isDeleted: true,
          archivedAt: null,
          deletedReason: DELETE_REASON.PARENT,
        },
        { $set: patch }
      ),
      adjustSubtreeXp({ userId, taskIds: allRestoredIds, action: 'award' }),
    ]);

    await touchUserActivity(userId);
    return res.status(200).json({ message: 'Task restored successfully', task: restoredTask });
  } catch (error) {
    console.error('Error restoreTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const deletePermanentTask = async (req, res) => {
  let claimedTask = null;
  try {
    const userId = getAuthenticatedUserId(req);
    const existing = await Task.findOne({ _id: req.params.id, userId, isDeleted: true, archivedAt: null });
    if (!existing) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const claimedAt = new Date();
    claimedTask = await claimTaskForDeletion(Task, {
      taskId: req.params.id,
      userId,
      now: claimedAt,
    });
    if (!claimedTask) {
      const stillInTrash = await Task.exists({ _id: req.params.id, userId, isDeleted: true, archivedAt: null });
      if (!stillInTrash) return res.status(404).json({ message: 'Task not found' });
      return res.status(409).json({ message: 'This task is already being permanently deleted. Try again shortly.' });
    }

    const patch = buildArchivePatch({
      reason: existing.deletedReason || DELETE_REASON.MANUAL,
      at: claimedAt,
    });
    const taskIds = await getSubtreeIds({ userId, taskId: claimedTask._id, isDeleted: true });
    const archived = await Task.findOneAndUpdate(
      {
        _id: claimedTask._id,
        userId,
        isDeleted: true,
        archivedAt: null,
        cleanupClaimedAt: claimedTask.cleanupClaimedAt,
      },
      { $set: patch },
      { returnDocument: 'after' }
    );
    if (!archived) {
      throw new Error('Task changed while it was being permanently deleted.');
    }

    await Promise.all([
      Task.updateMany(
        { _id: { $in: taskIds.slice(1) }, userId, isDeleted: true, archivedAt: null },
        { $set: patch }
      ),
      Attachment.updateMany(
        { taskId: { $in: taskIds }, ownerId: userId, isDeleted: true, archivedAt: null },
        { $set: patch }
      ),
    ]);

    await touchUserActivity(userId);
    return res.status(200).json({ message: 'Task archived', task: archived });
  } catch (error) {
    if (claimedTask) {
      try {
        await releaseTaskDeletionClaim(Task, claimedTask);
      } catch (releaseError) {
        console.error('Could not release task deletion claim:', releaseError);
      }
    }
    console.error('Error deletePermanentTask:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const clearTrash = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(400).json({ message: 'userId is required.' });
    }

    const tasks = await Task.find({ userId, isDeleted: true, archivedAt: null })
      .select('_id deletedReason');
    const at = new Date();
    let deletedCount = 0;
    let attachmentCount = 0;
    const failures = [];

    for (const task of tasks) {
      const claimed = await claimTaskForDeletion(Task, {
        taskId: task._id,
        userId,
        now: new Date(),
      });
      if (!claimed) {
        failures.push({ taskId: task._id, error: new Error('A cleanup claim is already active.') });
        continue;
      }

      try {
        const patch = buildArchivePatch({
          reason: task.deletedReason || DELETE_REASON.MANUAL,
          at,
        });
        const taskIds = await getSubtreeIds({ userId, taskId: task._id, isDeleted: true });
        const [taskResult, attachmentResult] = await Promise.all([
          Task.updateMany(
            { _id: { $in: taskIds }, userId, isDeleted: true, archivedAt: null },
            { $set: patch }
          ),
          Attachment.updateMany(
            { taskId: { $in: taskIds }, ownerId: userId, isDeleted: true, archivedAt: null },
            { $set: patch }
          ),
        ]);
        deletedCount += taskResult.modifiedCount || 0;
        attachmentCount += attachmentResult.modifiedCount || 0;
      } catch (error) {
        await releaseTaskDeletionClaim(Task, claimed);
        failures.push({ taskId: task._id, error });
      }
    }

    const remainingAttachments = await Attachment.updateMany(
      { ownerId: userId, isDeleted: true, archivedAt: null },
      { $set: { archivedAt: at } }
    );
    attachmentCount += remainingAttachments.modifiedCount || 0;

    await touchUserActivity(userId);
    if (failures.length) {
      failures.forEach(({ taskId, error }) => {
        console.error(`Could not archive trash task ${taskId}:`, error);
      });
      return res.status(500).json({
        message: 'Some tasks could not be archived or are already being cleaned up. Retry after the current operation finishes.',
        deletedCount,
      });
    }

    return res.status(200).json({
      message: 'Trash cleared successfully',
      deletedCount,
      attachmentCount,
    });
  } catch (error) {
    console.error('Error clearTrash:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const getTrashTasks = async (req, res) => {
  try {
    const { status, period, start, endExclusive } = req.query;
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(400).json({ message: 'userId is required.' });
    }

    const filter = {
      userId,
      isDeleted: true,
      archivedAt: null,
    };

    if (status && status !== 'all') {
      if (!['active', 'complete'].includes(status)) {
        return res.status(400).json({ message: 'Invalid status filter.' });
      }
      filter.status = status;
    }

    const dateFilter = getTrashDateFilter({ start, endExclusive, period });
    if (dateFilter) {
      filter.deletedAt = dateFilter;
    }

    const tasks = await Task.find(filter).sort({ deletedAt: -1 }).lean();
    await touchUserActivity(userId);
    return res.status(200).json(tasks);
  } catch (error) {
    console.error('Error getTrashTasks:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};
