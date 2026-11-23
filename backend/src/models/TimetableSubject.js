import mongoose from 'mongoose';
import { TIMETABLE_COLORS, TIMETABLE_SESSIONS } from '../utils/timetable.js';

const timetableSubjectSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    dayOfWeek: {
      type: Number,
      required: true,
      min: 1,
      max: 7,
    },
    session: {
      type: String,
      required: true,
      enum: TIMETABLE_SESSIONS,
    },
    periodNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 40,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    room: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    teacher: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    color: {
      type: String,
      enum: TIMETABLE_COLORS,
      default: TIMETABLE_COLORS[0],
    },
  },
  { timestamps: true }
);

// A single period slot can only hold one subject, which also makes concurrent
// creates for the same slot safe (the second insert fails on the unique index).
timetableSubjectSchema.index(
  { userId: 1, dayOfWeek: 1, session: 1, periodNumber: 1 },
  { unique: true }
);

const TimetableSubject = mongoose.model('TimetableSubject', timetableSubjectSchema);
export default TimetableSubject;
