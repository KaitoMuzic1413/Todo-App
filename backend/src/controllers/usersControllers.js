import mongoose from 'mongoose';
import User from '../models/User.js';
import Task from '../models/Task.js';
import Attachment from '../models/Attachment.js';
import RefreshToken from '../models/RefreshToken.js';
import { buildTrashPatch, DELETE_REASON } from '../utils/deletion.js';
import { clearRefreshTokenCookie } from '../utils/cookies.js';
import CalendarNote from '../models/CalendarNote.js';
import NotificationRecipient from '../models/NotificationRecipient.js';
import Notification from '../models/Notification.js';
import PushSubscription from '../models/PushSubscription.js';
import InviteCode from '../models/InviteCode.js';
import FocusSession from '../models/FocusSession.js';
import GamificationEvent from '../models/GamificationEvent.js';
import { sendEmail } from '../utils/email.js';
import { validatePreferenceUpdates } from '../utils/userPreferences.js';
import { deleteGridFsFileIfExists, deleteGridFsFilesSafely } from '../utils/deleteGridFsFiles.js';
import { env } from '../config/env.js';

const INACTIVE_ACCOUNT_DAYS = 90;
const DELETION_NOTICE_DAYS = 3;
const DAY_IN_MS = 24 * 60 * 60 * 1000;
export const getUserPreferences = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('preferences');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    return res.status(200).json({ preferences: user.preferences.toObject() });
  } catch (error) {
    console.error('Get user preferences error:', error);
    return res.status(500).json({ message: 'Unable to load preferences.' });
  }
};

export const updateUserPreferences = async (req, res) => {
  try {
    const { updates, error: validationError } = validatePreferenceUpdates(req.body);
    if (validationError) return res.status(400).json({ message: validationError });

    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: updates },
      { returnDocument: 'after', runValidators: true, select: 'preferences' }
    );
    if (!user) return res.status(404).json({ message: 'User not found.' });
    return res.status(200).json({ preferences: user.preferences.toObject() });
  } catch (error) {
    console.error('Update user preferences error:', error);
    return res.status(500).json({ message: 'Unable to update preferences.' });
  }
};

export const updateCurrentUserAvatar = async (req, res) => {
  try {
    const avatarUrl = typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl : '';
    const allowedImageDataUrl = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/;
    if (!allowedImageDataUrl.test(avatarUrl) || avatarUrl.length > 1400000) {
      return res.status(400).json({ message: 'Choose a valid image smaller than 1 MB.' });
    }

    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: { avatarUrl } },
      { returnDocument: 'after', runValidators: true, select: '_id email name avatarUrl' }
    );
    if (!user) return res.status(404).json({ message: 'User not found.' });
    return res.status(200).json({ user: { _id: user._id, email: user.email, name: user.name, avatarUrl: user.avatarUrl || '' } });
  } catch (error) {
    console.error('Update user avatar error:', error);
    return res.status(500).json({ message: 'Unable to update your profile picture.' });
  }
};

export const updateCurrentUserName = async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 80) {
      return res.status(400).json({ message: 'Name must contain 1 to 80 characters.' });
    }

    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: { name } },
      { returnDocument: 'after', runValidators: true, select: '_id email name avatarUrl' }
    );
    if (!user) return res.status(404).json({ message: 'User not found.' });
    return res.status(200).json({ user: { _id: user._id, email: user.email, name: user.name, avatarUrl: user.avatarUrl || '' } });
  } catch (error) {
    console.error('Update user name error:', error);
    return res.status(500).json({ message: 'Unable to update your name.' });
  }
};

export const markUserActive = async (userId) => {
  if (!userId) return;
  await User.findByIdAndUpdate(userId, {
    lastActiveAt: new Date(),
    inactiveDeletionNoticeSentAt: null,
  }, { returnDocument: 'after' });
};

const deactivateUserData = async ({ userId, reason }) => {
  const at = new Date();
  const patch = buildTrashPatch({ reason, at });
  const [tasks] = await Promise.all([
    Task.updateMany({ userId, isDeleted: false }, patch),
    Attachment.updateMany({ ownerId: userId, isDeleted: false }, patch),
  ]);
  return tasks.modifiedCount || tasks.matchedCount || 0;
};

const deactivateUserAccount = async ({ user, reason, dataReason = reason }) => {
  const now = new Date();
  const claimed = await User.findOneAndUpdate(
    { _id: user._id, isDeleted: false },
    {
      $set: {
        isDeleted: true,
        deletedAt: now,
        deletionReason: reason,
        inactiveDeletionNoticeSentAt: null,
      },
      $inc: { sessionVersion: 1 },
    },
    { returnDocument: 'after' }
  );
  if (!claimed) return null;

  const [, taskCount] = await Promise.all([
    RefreshToken.deleteMany({ userId: user._id }),
    deactivateUserData({ userId: user._id, reason: dataReason }),
  ]);
  return taskCount;
};

export const deactivateCurrentUser = async (req, res) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ message: 'Authentication required.' });

    const user = await User.findOne({ _id: userId, isDeleted: false }).select('_id email');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const taskCount = await deactivateUserAccount({
      user,
      reason: 'self',
      dataReason: DELETE_REASON.ACCOUNT,
    });
    if (taskCount === null) return res.status(409).json({ message: 'The account state changed. Please try again.' });

    clearRefreshTokenCookie(res);
    return res.status(200).json({
      message: 'Account deactivated. Sign in again to restore your data.',
      code: 'ACCOUNT_DEACTIVATED',
    });
  } catch (error) {
    console.error('Deactivate account error:', error);
    return res.status(500).json({ message: 'Unable to deactivate the account.' });
  }
};

export const cleanupInactiveUsers = async () => {
  try {
    const now = new Date();
    const deletionCutoff = new Date(now.getTime() - INACTIVE_ACCOUNT_DAYS * DAY_IN_MS);
    const noticeCutoff = new Date(now.getTime() - (INACTIVE_ACCOUNT_DAYS - DELETION_NOTICE_DAYS) * DAY_IN_MS);
    const inactivityFilter = [
      { lastActiveAt: { $lte: noticeCutoff } },
      { lastActiveAt: null },
      { lastActiveAt: { $exists: false } },
    ];
    const usersNeedingNotice = await User.find({
      $or: inactivityFilter,
      inactiveDeletionNoticeSentAt: null,
    }).select('_id email lastActiveAt createdAt');

    for (const user of usersNeedingNotice) {
      const claimedAt = new Date();
      const claimedUser = await User.findOneAndUpdate(
        {
          _id: user._id,
          inactiveDeletionNoticeSentAt: null,
          $or: inactivityFilter,
        },
        { $set: { inactiveDeletionNoticeSentAt: claimedAt } },
        { returnDocument: 'after' }
      );
      if (!claimedUser) continue;

      const lastActive = user.lastActiveAt || user.createdAt || now;
      const inactiveDeletionDate = lastActive.getTime() + INACTIVE_ACCOUNT_DAYS * DAY_IN_MS;
      const minimumGraceDate = claimedAt.getTime() + DELETION_NOTICE_DAYS * DAY_IN_MS;
      const deletionDate = new Date(Math.max(inactiveDeletionDate, minimumGraceDate));
      try {
        await sendEmail({
          to: user.email,
          subject: 'Your Todo App account will be deleted soon',
          html: `
            <div style="font-family: sans-serif; padding: 20px;">
              <h2>Your account is scheduled for deletion</h2>
              <p>We noticed that you have not signed in to your Todo App account for a while.</p>
              <p>Your account and its associated data are scheduled to be deleted on ${deletionDate.toUTCString()} because of inactivity.</p>
              <p>Sign in before that date to keep your account. Your inactivity period will then restart.</p>
              <p>If you no longer need your account, no action is required.</p>
            </div>
          `,
        });
      } catch (error) {
        await User.updateOne(
          { _id: user._id, inactiveDeletionNoticeSentAt: claimedAt },
          { $set: { inactiveDeletionNoticeSentAt: null } }
        );
        console.error(`Could not send account deletion notice to ${user.email}:`, error);
      }
    }

    const noticeMaturedAt = new Date(now.getTime() - DELETION_NOTICE_DAYS * DAY_IN_MS);
    const inactiveUsers = await User.find({
      inactiveDeletionNoticeSentAt: { $lte: noticeMaturedAt },
      $or: [
        { lastActiveAt: { $lte: deletionCutoff } },
        { lastActiveAt: null },
        { lastActiveAt: { $exists: false } },
      ],
    }).select('_id email isDeleted deletionReason');

    let deactivatedUsers = 0;
    let deactivatedTasks = 0;
    let deletedUsers = 0;
    let deletedTasks = 0;

    for (const user of inactiveUsers) {
      if (user.isDeleted && user.deletionReason === DELETE_REASON.INACTIVE) {
        const attachments = await Attachment.find({ ownerId: user._id }).select('_id fileId');
        if (attachments.length) {
          if (!mongoose.connection.db) {
            console.error(`Cannot delete inactive user ${user._id}: GridFS is unavailable.`);
            continue;
          }

          const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'attachments' });
          const { deletedIds, failures } = await deleteGridFsFilesSafely(
            attachments,
            (fileId) => deleteGridFsFileIfExists(bucket, fileId)
          );

          if (deletedIds.length) {
            await Attachment.deleteMany({ _id: { $in: deletedIds }, ownerId: user._id });
          }

          if (failures.length) {
            failures.forEach(({ id, error }) => {
              console.error(`Could not delete inactive user attachment ${id}; account cleanup was deferred:`, error);
            });
            // Keep the account and its records until every linked file is confirmed deleted.
            continue;
          }
        }

        const taskResult = await Task.deleteMany({ userId: user._id });
        deletedTasks += taskResult.deletedCount || 0;
        await CalendarNote.deleteMany({ userId: user._id });
        await FocusSession.deleteMany({ userId: user._id });
        await GamificationEvent.deleteMany({ userId: user._id });
        await Attachment.deleteMany({ ownerId: user._id });
        await NotificationRecipient.deleteMany({ userId: user._id });
        await Notification.deleteMany({
          $or: [
            { targetType: 'user', targetId: user._id },
            { createdBy: user._id },
          ],
        });
        await InviteCode.deleteMany({ createdBy: user._id });
        await InviteCode.updateMany(
          { 'usedBy.userId': user._id },
          { $pull: { usedBy: { userId: user._id } } }
        );
        await PushSubscription.deleteMany({ userId: user._id });
        await RefreshToken.deleteMany({ userId: user._id });
        const deletedUser = await User.findByIdAndDelete(user._id);
        if (deletedUser) deletedUsers += 1;
        continue;
      }

      const taskCount = await deactivateUserAccount({ user, reason: DELETE_REASON.INACTIVE });
      if (taskCount === null) continue;
      deactivatedUsers += 1;
      deactivatedTasks += taskCount;
    }

    return { deactivatedUsers, deactivatedTasks, deletedUsers, deletedTasks };
  } catch (error) {
    console.error('Error cleanupInactiveUsers:', error);
    return { deactivatedUsers: 0, deactivatedTasks: 0 };
  }
};

const purgeUserRecords = async (user) => {
  const attachments = await Attachment.find({ ownerId: user._id }).select('_id fileId');
  if (attachments.length) {
    if (!mongoose.connection.db) {
      console.error(`Cannot purge user ${user._id}: GridFS is unavailable.`);
      return false;
    }

    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'attachments' });
    const { deletedIds, failures } = await deleteGridFsFilesSafely(
      attachments,
      (fileId) => deleteGridFsFileIfExists(bucket, fileId)
    );

    if (failures.length) {
      failures.forEach(({ id, error }) => {
        console.error(`Could not purge attachment ${id} for user ${user._id}:`, error);
      });
      return false;
    }

    if (deletedIds.length) {
      await Attachment.deleteMany({ _id: { $in: deletedIds }, ownerId: user._id });
    }
  }

  await Promise.all([
    Task.deleteMany({ userId: user._id }),
    Attachment.deleteMany({ ownerId: user._id }),
    CalendarNote.deleteMany({ userId: user._id }),
    FocusSession.deleteMany({ userId: user._id }),
    GamificationEvent.deleteMany({ userId: user._id }),
    NotificationRecipient.deleteMany({ userId: user._id }),
    Notification.deleteMany({
      $or: [
        { targetType: 'user', targetId: user._id },
        { createdBy: user._id },
      ],
    }),
    InviteCode.deleteMany({ createdBy: user._id }),
    PushSubscription.deleteMany({ userId: user._id }),
    RefreshToken.deleteMany({ userId: user._id }),
  ]);
  await InviteCode.updateMany(
    { 'usedBy.userId': user._id },
    { $pull: { usedBy: { userId: user._id } } }
  );
  await User.findByIdAndDelete(user._id);
  return true;
};

export const adminDeactivateUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'A valid user id is required.' });
    }
    if (req.body?.confirmation !== 'DELETE') {
      return res.status(400).json({ message: "Type DELETE to confirm deactivation." });
    }
    if (String(id) === String(req.user?.userId)) {
      return res.status(400).json({ message: 'You cannot deactivate your own account here.' });
    }

    const user = await User.findOne({ _id: id, isDeleted: false });
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const taskCount = await deactivateUserAccount({
      user,
      reason: DELETE_REASON.ADMIN,
      dataReason: DELETE_REASON.ACCOUNT,
    });
    if (taskCount === null) {
      return res.status(409).json({ message: 'The account state changed. Please try again.' });
    }

    return res.status(200).json({
      message: 'Account deactivated.',
      code: 'ACCOUNT_DEACTIVATED',
      affectedTasks: taskCount,
    });
  } catch (error) {
    console.error('Admin deactivate user error:', error);
    return res.status(500).json({ message: 'Unable to deactivate the account.' });
  }
};

export const adminPurgeUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'A valid user id is required.' });
    }
    if (req.body?.confirmation !== 'PURGE') {
      return res.status(400).json({ message: "Type PURGE to confirm permanent deletion." });
    }

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (!user.isDeleted || ![DELETE_REASON.INACTIVE, DELETE_REASON.ADMIN].includes(user.deletionReason)) {
      return res.status(409).json({ message: 'Only deactivated administrative or inactive accounts can be purged.' });
    }

    const retentionCutoff = new Date(Date.now() - env.deletedAccountRetentionDays * DAY_IN_MS);
    if (!user.deletedAt || user.deletedAt > retentionCutoff) {
      return res.status(409).json({
        message: `Accounts can be purged after ${env.deletedAccountRetentionDays} days.`,
      });
    }

    const purged = await purgeUserRecords(user);
    if (!purged) {
      return res.status(409).json({ message: 'Some linked files could not be removed. Purge was deferred.' });
    }

    return res.status(200).json({ message: 'Account and linked data permanently deleted.' });
  } catch (error) {
    console.error('Admin purge user error:', error);
    return res.status(500).json({ message: 'Unable to purge the account.' });
  }
};

export const getCurrentUser = async (req, res) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ message: 'Authentication required.' });

    const user = await User.findById(userId).select('_id email name avatarUrl lastActiveAt');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    return res.status(200).json({ user });
  } catch (error) {
    console.error('Error getCurrentUser:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};

export const getAuthenticatedCurrentUser = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('_id email name avatarUrl lastActiveAt isAdmin');
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const adminEmail = process.env.ADMIN_EMAIL ? String(process.env.ADMIN_EMAIL).toLowerCase().trim() : '';
    if (adminEmail && user.email?.toLowerCase().trim() === adminEmail && !user.isAdmin) {
      user.isAdmin = true;
      await user.save();
    }

    return res.status(200).json({ user: { ...user.toObject(), isAdmin: Boolean(user.isAdmin) } });
  } catch (error) {
    console.error('Get authenticated user error:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};
