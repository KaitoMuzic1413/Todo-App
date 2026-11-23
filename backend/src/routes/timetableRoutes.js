import express from 'express';
import verifyToken from '../middleware/authMiddleware.js';
import {
  copyTimetableDay,
  createTimetableSubject,
  deleteTimetableSubject,
  getTimetable,
  saveTimetableSettings,
  updateTimetableSubject,
} from '../controllers/timetableController.js';

const router = express.Router();

router.use(verifyToken);

router.get('/', getTimetable);
router.put('/settings', saveTimetableSettings);
router.post('/subjects', createTimetableSubject);
router.post('/subjects/copy-day', copyTimetableDay);
router.put('/subjects/:id', updateTimetableSubject);
router.delete('/subjects/:id', deleteTimetableSubject);

export default router;
