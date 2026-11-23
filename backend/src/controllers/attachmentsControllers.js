import mongoose from 'mongoose';
import Attachment from '../models/Attachment.js';
import Task from '../models/Task.js';
import { checkAttachmentQuota } from '../utils/premium.js';
import { validateFileSignature } from '../utils/fileValidation.js';
import { buildArchivePatch, buildRestorePatch, buildTrashPatch, DELETE_REASON } from '../utils/deletion.js';
import { deleteGridFsFileIfExists, deleteGridFsFilesSafely } from '../utils/deleteGridFsFiles.js';
import { getAttachmentContentDisposition } from '../utils/attachmentHeaders.js';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = /^(image\/(jpeg|png|gif|webp|bmp|heic|heif|avif)|audio\/(mpeg|wav|x-wav|ogg|aac|mp4|opus|flac|x-flac|x-ms-wma|midi|x-midi)|application\/(pdf|rtf|msword|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)|vnd\.ms-excel|vnd\.ms-powerpoint|json|xml)|text\/(plain|markdown|x-markdown|csv|xml))$/i;
const ALLOWED_FILE_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif', 'avif',
  'mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'wma', 'mid', 'midi',
  'txt', 'md', 'markdown', 'rtf', 'pdf', 'doc', 'docx', 'odt',
  'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp', 'csv', 'json', 'xml',
]);
const VIDEO_FILE_EXTENSION = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|mpg|mpeg|3gp)$/i;
let legacyAttachmentTtlIndexRemoved = false;

const getOwnerId = (req) => req.user?.userId;

export const cleanupExpiredTrashAttachments = async () => {
  try {
    if (!legacyAttachmentTtlIndexRemoved) {
      try {
        await Attachment.collection.dropIndex('deletedAt_1');
      } catch (error) {
        if (error.code !== 27 && error.code !== 26 && error.codeName !== 'IndexNotFound' && error.codeName !== 'NamespaceNotFound') throw error;
      }
      legacyAttachmentTtlIndexRemoved = true;
    }
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const expired = await Attachment.find({
      isDeleted: true,
      archivedAt: null,
      deletedAt: { $lte: cutoff },
    }).select('_id fileId taskId');

    if (!expired.length) return 0;

    // A trashed parent task owns the retention lifecycle of its attachments.
    // Leave those files for task cleanup so a failed task deletion cannot be
    // bypassed by this attachment-only cleanup pass.
    const linkedTaskIds = [...new Set(expired.filter((item) => item.taskId).map((item) => String(item.taskId)))];
    const trashedTasks = linkedTaskIds.length
      ? await Task.find({ _id: { $in: linkedTaskIds }, isDeleted: true, archivedAt: null }).select('_id')
      : [];
    const trashedTaskIds = new Set(trashedTasks.map((task) => String(task._id)));
    const eligible = expired.filter((item) => !item.taskId || !trashedTaskIds.has(String(item.taskId)));
    if (!eligible.length) return 0;

    const result = await Attachment.updateMany(
      { _id: { $in: eligible.map((item) => item._id) } },
      { $set: { archivedAt: new Date() } }
    );
    return result.modifiedCount || 0;
  } catch (error) {
    console.error('Expired attachment cleanup error:', error);
    return 0;
  }
};

const getBucket = () => {
  if (mongoose.connection.readyState !== 1) throw new Error('Database is not connected.');
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'attachments' });
};

export const deleteAttachmentRecords = async ({ taskId, ownerId }) => {
  const result = await Attachment.updateMany(
    { taskId, ownerId, isDeleted: true, archivedAt: null },
    { $set: { archivedAt: new Date() } }
  );
  return result.modifiedCount || 0;
};

export const uploadAttachment = async (req, res) => {
  let uploadFileId = null;
  let uploadBucket = null;
  let uploadAttempted = false;

  try {
    const ownerId = getOwnerId(req);
    const { taskId = null, title = '', description = '' } = req.body;
    const file = req.file;

    if (!ownerId || !file) {
      return res.status(400).json({ message: 'A file is required.' });
    }
    if (!title.trim()) {
      return res.status(400).json({ message: 'File title is required.' });
    }

    if (taskId && !mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({ message: 'Invalid task id.' });
    }

    if (taskId) {
      const task = await Task.exists({ _id: taskId, userId: ownerId, isDeleted: false });
      if (!task) return res.status(404).json({ message: 'Task not found.' });
    }

    if (file.size < 1 || file.size > MAX_FILE_SIZE) {
      return res.status(400).json({ message: 'Files must be smaller than 10 MB.' });
    }
    if (file.mimetype.toLowerCase().startsWith('video/') || VIDEO_FILE_EXTENSION.test(file.originalname)) {
      return res.status(400).json({ message: 'Video files cannot be uploaded to the archive.' });
    }
    const extension = file.originalname.split('.').pop()?.toLowerCase();
    if (!ALLOWED_TYPES.test(file.mimetype) && !ALLOWED_FILE_EXTENSIONS.has(extension)) {
      return res.status(400).json({ message: 'This file type is not supported.' });
    }

    const signature = validateFileSignature({ buffer: file.buffer, mimeType: file.mimetype });
    if (!signature.valid) {
      return res.status(400).json({ message: signature.message });
    }

    const { snapshot, exceeded } = await checkAttachmentQuota(ownerId);
    if (exceeded) {
      return res.status(403).json({
        code: 'ATTACHMENT_QUOTA_EXCEEDED',
        message: snapshot.premiumActive
          ? 'You have reached the maximum number of archived files for this plan.'
          : 'You have reached the free file archive limit. Upgrade to Premium to store more files.',
        quota: snapshot,
      });
    }

    const fileId = new mongoose.Types.ObjectId();
    const bucket = getBucket();
    uploadFileId = fileId;
    uploadBucket = bucket;
    uploadAttempted = true;

    await new Promise((resolve, reject) => {
      const uploadStream = bucket.openUploadStreamWithId(fileId, file.originalname, {
        metadata: { ownerId: String(ownerId), mimeType: file.mimetype },
        contentType: file.mimetype,
      });
      uploadStream.on('error', reject);
      uploadStream.on('finish', resolve);
      uploadStream.end(file.buffer);
    });

    const attachment = await Attachment.create({
      ownerId,
      taskId,
      fileId,
      originalName: file.originalname,
      title: title.trim(),
      description: description.trim(),
      mimeType: file.mimetype,
      size: file.size,
    });

    if (taskId) {
      const stillActive = await Task.exists({ _id: taskId, userId: ownerId, isDeleted: false });
      if (!stillActive) {
        attachment.isDeleted = true;
        attachment.deletedReason = DELETE_REASON.PARENT;
        attachment.deletedAt = new Date();
        await attachment.save();
      }
    }

    return res.status(201).json({ attachment });
  } catch (error) {
    if (uploadAttempted && uploadBucket && uploadFileId) {
      try {
        await deleteGridFsFileIfExists(uploadBucket, uploadFileId);
      } catch (cleanupError) {
        console.error('Could not clean up failed GridFS upload:', cleanupError);
      }
    }
    console.error('Attachment upload failed:', error);
    return res.status(500).json({ message: 'Unable to upload file.' });
  }
};

export const listAttachments = async (req, res) => {
  try {
    const attachments = await Attachment.find({ ownerId: getOwnerId(req), isDeleted: false })
      .sort({ pinned: -1, createdAt: -1 });
    return res.status(200).json(attachments);
  } catch (error) {
    console.error('List attachments error:', error);
    return res.status(500).json({ message: 'Unable to load file archive.' });
  }
};

export const listTrashAttachments = async (req, res) => {
  try {
    const attachments = await Attachment.find({ ownerId: getOwnerId(req), isDeleted: true, archivedAt: null })
      .sort({ deletedAt: -1 });
    return res.status(200).json(attachments);
  } catch (error) {
    console.error('List deleted attachments error:', error);
    return res.status(500).json({ message: 'Unable to load deleted files.' });
  }
};

export const deleteAttachment = async (req, res) => {
  try {
    const attachment = await Attachment.findOne({
      _id: req.params.id,
      ownerId: getOwnerId(req),
      isDeleted: false,
    });
    if (!attachment) return res.status(404).json({ message: 'Attachment not found.' });

    Object.assign(attachment, buildTrashPatch({ reason: DELETE_REASON.MANUAL }));
    await attachment.save();
    return res.status(200).json({ message: 'Attachment moved to trash.' });
  } catch (error) {
    console.error('Delete attachment error:', error);
    return res.status(500).json({ message: 'Unable to delete attachment.' });
  }
};

export const updateAttachment = async (req, res) => {
  try {
    const attachment = await Attachment.findOne({
      _id: req.params.id,
      ownerId: getOwnerId(req),
      isDeleted: false,
    });
    if (!attachment) return res.status(404).json({ message: 'Attachment not found.' });

    const { title, description, pinned, important } = req.body;
    if (title !== undefined && !String(title).trim()) {
      return res.status(400).json({ message: 'Image title is required.' });
    }
    if (title !== undefined) attachment.title = String(title).trim();
    if (description !== undefined) attachment.description = String(description).trim();
    if (pinned !== undefined) attachment.pinned = Boolean(pinned);
    if (important !== undefined) attachment.important = Boolean(important);
    await attachment.save();
    return res.status(200).json({ attachment });
  } catch (error) {
    console.error('Update attachment error:', error);
    return res.status(500).json({ message: 'Unable to update file.' });
  }
};

export const restoreAttachment = async (req, res) => {
  try {
    const ownerId = getOwnerId(req);
    const attachment = await Attachment.findOne({
      _id: req.params.id,
      ownerId,
      isDeleted: true,
      archivedAt: null,
    });
    if (!attachment) return res.status(404).json({ message: 'Attachment not found.' });

    if (attachment.taskId) {
      const task = await Task.findOne({ _id: attachment.taskId, userId: ownerId })
        .select('isDeleted archivedAt')
        .lean();
      if (!task || task.archivedAt) {
        return res.status(409).json({ code: 'PARENT_TASK_ARCHIVED', message: 'The parent task is no longer available.' });
      }
      if (task.isDeleted) {
        return res.status(409).json({ code: 'PARENT_TASK_TRASHED', message: 'Restore the parent task first.' });
      }
    }

    Object.assign(attachment, buildRestorePatch());
    await attachment.save();
    return res.status(200).json({ message: 'Attachment restored.' });
  } catch (error) {
    console.error('Restore attachment error:', error);
    return res.status(500).json({ message: 'Unable to restore attachment.' });
  }
};

export const deleteAttachmentPermanently = async (req, res) => {
  try {
    const attachment = await Attachment.findOne({
      _id: req.params.id,
      ownerId: getOwnerId(req),
      isDeleted: true,
    });
    if (!attachment) return res.status(404).json({ message: 'Attachment not found.' });

    if (!attachment.archivedAt) {
      Object.assign(attachment, buildArchivePatch({ reason: attachment.deletedReason || DELETE_REASON.MANUAL }));
      await attachment.save();
      return res.status(200).json({ message: 'Attachment archived.' });
    }

    // Do not remove the database record unless GridFS confirms deletion.
    await deleteGridFsFileIfExists(getBucket(), attachment.fileId);
    await attachment.deleteOne();
    return res.status(200).json({ message: 'Attachment permanently deleted.' });
  } catch (error) {
    console.error('Permanent attachment deletion error:', error);
    return res.status(500).json({ message: 'Unable to permanently delete attachment.' });
  }
};

export const clearTrashAttachments = async (req, res) => {
  try {
    const ownerId = getOwnerId(req);
    const attachments = await Attachment.find({
      ownerId,
      isDeleted: true,
    }).select('_id fileId taskId archivedAt');

    const linkedTaskIds = [...new Set(attachments.filter((item) => item.taskId).map((item) => String(item.taskId)))];
    const trashedTasks = linkedTaskIds.length
      ? await Task.find({ _id: { $in: linkedTaskIds }, isDeleted: true, archivedAt: null }).select('_id')
      : [];
    const trashedTaskIds = new Set(trashedTasks.map((task) => String(task._id)));
    const eligible = attachments.filter((item) => !item.taskId || !trashedTaskIds.has(String(item.taskId)));
    const skipped = attachments.filter((item) => !eligible.includes(item));

    const pendingArchive = eligible.filter((item) => !item.archivedAt);
    const alreadyArchived = eligible.filter((item) => item.archivedAt);
    if (pendingArchive.length) {
      await Attachment.updateMany(
        { _id: { $in: pendingArchive.map((item) => item._id) } },
        { $set: { archivedAt: new Date() } }
      );
    }

    let deletedIds = [];
    let failures = [];
    if (alreadyArchived.length) {
      const bucket = getBucket();
      ({ deletedIds, failures } = await deleteGridFsFilesSafely(
        alreadyArchived,
        (fileId) => deleteGridFsFileIfExists(bucket, fileId)
      ));

      for (const failure of failures) {
        console.error(`GridFS delete failed for attachment ${failure.id}:`, failure.error);
      }

      if (deletedIds.length) {
        await Attachment.deleteMany({
          _id: { $in: deletedIds },
          ownerId,
          isDeleted: true,
        });
      }
    }

    if (failures.length || skipped.length) {
      return res.status(500).json({
        message: 'Some files could not be cleared. Files linked to trashed tasks must be cleared with their parent tasks.',
        deletedCount: deletedIds.length,
      });
    }

    return res.status(200).json({
      message: 'Deleted files cleared.',
      deletedCount: pendingArchive.length + deletedIds.length,
    });
  } catch (error) {
    console.error('Clear deleted attachments error:', error);
    return res.status(500).json({ message: 'Unable to clear deleted files.' });
  }
};

export const downloadAttachment = async (req, res) => {
  try {
    const attachment = await Attachment.findOne({
      _id: req.params.id,
      ownerId: getOwnerId(req),
      isDeleted: false,
      archivedAt: null,
    });
    if (!attachment) return res.status(404).json({ message: 'Attachment not found.' });

    const bucket = getBucket();
    const downloadStream = bucket.openDownloadStream(attachment.fileId);
    res.setHeader('Content-Type', attachment.mimeType);

    res.setHeader(
      'Content-Disposition',
      getAttachmentContentDisposition(attachment.mimeType, attachment.originalName, req.query.preview === 'true')
    );
    downloadStream.on('error', () => res.status(404).json({ message: 'File data not found.' }));
    downloadStream.pipe(res);
  } catch (error) {
    console.error('Create download URL error:', error);
    return res.status(500).json({ message: 'Unable to prepare file download.' });
  }
};
