import mongoose from 'mongoose';
import TimetableSetting from '../models/TimetableSetting.js';
import TimetableSubject from '../models/TimetableSubject.js';
import {
  normalizeTimetableSettings,
  TIMETABLE_COLORS,
  TIMETABLE_SESSIONS,
  validateTimetableSettings,
} from '../utils/timetable.js';

const serializeSettings = (doc) => ({
  settings: doc ? doc.toSettings() : normalizeTimetableSettings({}),
  version: doc?.version ?? 0,
  updatedAt: doc?.updatedAt ?? null,
});

const validateSubjectPayload = (body, { partial = false } = {}) => {
  const errors = [];
  const payload = {};
  const source = body && typeof body === 'object' ? body : {};

  const has = (key) => Object.hasOwn(source, key);

  if (!partial || has('dayOfWeek')) {
    const dayOfWeek = Number(source.dayOfWeek);
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
      errors.push('dayOfWeek must be between 1 (Monday) and 7 (Sunday).');
    } else {
      payload.dayOfWeek = dayOfWeek;
    }
  }

  if (!partial || has('session')) {
    if (!TIMETABLE_SESSIONS.includes(source.session)) {
      errors.push('session must be either "morning" or "afternoon".');
    } else {
      payload.session = source.session;
    }
  }

  if (!partial || has('periodNumber')) {
    const periodNumber = Number(source.periodNumber);
    if (!Number.isInteger(periodNumber) || periodNumber < 1 || periodNumber > 40) {
      errors.push('periodNumber must be between 1 and 40.');
    } else {
      payload.periodNumber = periodNumber;
    }
  }

  if (!partial || has('name')) {
    const name = typeof source.name === 'string' ? source.name.trim() : '';
    if (!name) {
      errors.push('Subject name is required.');
    } else if (name.length > 120) {
      errors.push('Subject name must be 120 characters or fewer.');
    } else {
      payload.name = name;
    }
  }

  if (has('room')) {
    const room = typeof source.room === 'string' ? source.room.trim() : '';
    if (room.length > 60) {
      errors.push('Room must be 60 characters or fewer.');
    } else {
      payload.room = room;
    }
  }

  if (has('teacher')) {
    const teacher = typeof source.teacher === 'string' ? source.teacher.trim() : '';
    if (teacher.length > 120) {
      errors.push('Teacher must be 120 characters or fewer.');
    } else {
      payload.teacher = teacher;
    }
  }

  if (has('color')) {
    if (!TIMETABLE_COLORS.includes(source.color)) {
      errors.push('Unknown subject color.');
    } else {
      payload.color = source.color;
    }
  }

  return { errors, payload };
};

const isDuplicateKeyError = (error) => error?.code === 11000;

export const getTimetable = async (req, res) => {
  try {
    const userId = req.user.userId;
    const [setting, subjects] = await Promise.all([
      TimetableSetting.findOne({ userId }),
      TimetableSubject.find({ userId }).sort({ dayOfWeek: 1, session: 1, periodNumber: 1 }).lean(),
    ]);

    return res.status(200).json({
      ...serializeSettings(setting),
      subjects: subjects.map(({ _id, ...subject }) => ({ _id, ...subject })),
    });
  } catch (error) {
    console.error('Error loading timetable:', error);
    return res.status(500).json({ message: 'Unable to load your timetable.' });
  }
};

export const saveTimetableSettings = async (req, res) => {
  const { valid, errors } = validateTimetableSettings(req.body);
  if (!valid) {
    return res.status(400).json({ message: errors[0], errors });
  }

  const settings = normalizeTimetableSettings(req.body);
  const providedVersion = Number.isInteger(Number(req.body?.version))
    ? Number(req.body.version)
    : null;

  try {
    const userId = req.user.userId;
    const existing = await TimetableSetting.findOne({ userId });

    if (providedVersion !== null && existing && existing.version !== providedVersion) {
      return res.status(409).json({
        message: 'Your timetable settings were changed on another device. Reload and try again.',
        code: 'TIMETABLE_VERSION_CONFLICT',
        ...serializeSettings(existing),
      });
    }

    const setting = await TimetableSetting.findOneAndUpdate(
      { userId },
      {
        $set: {
          studyDays: settings.studyDays,
          morning: settings.morning,
          afternoon: settings.afternoon,
        },
        $inc: { version: 1 },
        $setOnInsert: { userId },
      },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json(serializeSettings(setting));
  } catch (error) {
    console.error('Error saving timetable settings:', error);
    return res.status(500).json({ message: 'Unable to save your timetable settings.' });
  }
};

export const createTimetableSubject = async (req, res) => {
  const { errors, payload } = validateSubjectPayload(req.body);
  if (errors.length) {
    return res.status(400).json({ message: errors[0], errors });
  }

  try {
    const subject = await TimetableSubject.create({
      userId: req.user.userId,
      color: TIMETABLE_COLORS[0],
      room: '',
      teacher: '',
      ...payload,
    });
    return res.status(201).json({ subject: subject.toObject() });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return res.status(409).json({
        message: 'That period already has a subject for this day.',
        code: 'TIMETABLE_SLOT_TAKEN',
      });
    }
    console.error('Error creating timetable subject:', error);
    return res.status(500).json({ message: 'Unable to create the subject.' });
  }
};

export const updateTimetableSubject = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'A valid subject id is required.' });
  }

  const { errors, payload } = validateSubjectPayload(req.body, { partial: true });
  if (errors.length) {
    return res.status(400).json({ message: errors[0], errors });
  }
  if (!Object.keys(payload).length) {
    return res.status(400).json({ message: 'At least one subject field is required.' });
  }

  try {
    const subject = await TimetableSubject.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.userId },
      { $set: payload },
      { returnDocument: 'after', runValidators: true }
    );
    if (!subject) {
      return res.status(404).json({ message: 'Subject not found.' });
    }
    return res.status(200).json({ subject: subject.toObject() });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return res.status(409).json({
        message: 'That period already has a subject for this day.',
        code: 'TIMETABLE_SLOT_TAKEN',
      });
    }
    console.error('Error updating timetable subject:', error);
    return res.status(500).json({ message: 'Unable to update the subject.' });
  }
};

export const deleteTimetableSubject = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'A valid subject id is required.' });
  }

  try {
    const result = await TimetableSubject.deleteOne({
      _id: req.params.id,
      userId: req.user.userId,
    });
    if (!result.deletedCount) {
      return res.status(404).json({ message: 'Subject not found.' });
    }
    return res.status(200).json({ deleted: true });
  } catch (error) {
    console.error('Error deleting timetable subject:', error);
    return res.status(500).json({ message: 'Unable to delete the subject.' });
  }
};

// Copy every subject from one weekday to another. Runs as a bulk upsert so a
// whole day can be cloned atomically without racing individual requests.
export const copyTimetableDay = async (req, res) => {
  const fromDay = Number(req.body?.fromDayOfWeek);
  const toDay = Number(req.body?.toDayOfWeek);

  if (!Number.isInteger(fromDay) || fromDay < 1 || fromDay > 7
    || !Number.isInteger(toDay) || toDay < 1 || toDay > 7) {
    return res.status(400).json({ message: 'Both source and target days must be between 1 and 7.' });
  }
  if (fromDay === toDay) {
    return res.status(400).json({ message: 'Source and target days must be different.' });
  }

  try {
    const userId = req.user.userId;
    const sourceSubjects = await TimetableSubject.find({ userId, dayOfWeek: fromDay }).lean();

    await TimetableSubject.deleteMany({ userId, dayOfWeek: toDay });

    if (sourceSubjects.length) {
      await TimetableSubject.insertMany(sourceSubjects.map((subject) => ({
        userId,
        dayOfWeek: toDay,
        session: subject.session,
        periodNumber: subject.periodNumber,
        name: subject.name,
        room: subject.room,
        teacher: subject.teacher,
        color: subject.color,
      })));
    }

    const subjects = await TimetableSubject.find({ userId })
      .sort({ dayOfWeek: 1, session: 1, periodNumber: 1 })
      .lean();

    return res.status(200).json({
      copied: sourceSubjects.length,
      subjects: subjects.map(({ _id, ...subject }) => ({ _id, ...subject })),
    });
  } catch (error) {
    console.error('Error copying timetable day:', error);
    return res.status(500).json({ message: 'Unable to copy the day.' });
  }
};
