import mongoose from 'mongoose';
import {
  DEFAULT_SESSION_CONFIG,
  normalizeTimetableSettings,
  TIMETABLE_COLORS,
} from '../utils/timetable.js';

const sessionConfigSchema = new mongoose.Schema(
  {
    startTime: { type: String, trim: true, default: DEFAULT_SESSION_CONFIG.startTime },
    periodMinutes: { type: Number, min: 0, max: 600, default: DEFAULT_SESSION_CONFIG.periodMinutes },
    periodCount: { type: Number, min: 0, max: 40, default: DEFAULT_SESSION_CONFIG.periodCount },
    breakEvery: { type: Number, min: 1, max: 40, default: DEFAULT_SESSION_CONFIG.breakEvery },
    breakMinutes: { type: Number, min: 0, max: 600, default: DEFAULT_SESSION_CONFIG.breakMinutes },
  },
  { _id: false }
);

const timetableSettingSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    studyDays: {
      type: [{ type: Number, min: 1, max: 7 }],
      default: [],
    },
    morning: { type: sessionConfigSchema, default: () => ({}) },
    afternoon: { type: sessionConfigSchema, default: () => ({}) },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

timetableSettingSchema.index({ userId: 1 }, { unique: true });

// Normalize any document (new or legacy) into the canonical settings shape used
// by the API responses and the time calculator.
timetableSettingSchema.methods.toSettings = function toSettings() {
  return normalizeTimetableSettings({
    studyDays: this.studyDays,
    morning: this.morning,
    afternoon: this.afternoon,
  });
};

export const TIMETABLE_SUBJECT_COLORS = TIMETABLE_COLORS;

const TimetableSetting = mongoose.model('TimetableSetting', timetableSettingSchema);
export default TimetableSetting;
