import express from "express";
import {
  adminDeactivateUser,
  adminPurgeUser,
  deactivateCurrentUser,
  getAuthenticatedCurrentUser,
  getCurrentUser,
  getUserPreferences,
  updateCurrentUserAvatar,
  updateCurrentUserName,
  updateUserPreferences,
} from "../controllers/usersControllers.js";
import verifyToken from "../middleware/authMiddleware.js";
import requireAdmin from "../middleware/requireAdmin.js";

const router = express.Router();

router.get("/me", verifyToken, getCurrentUser);
router.get('/current', verifyToken, getAuthenticatedCurrentUser);
router.get('/preferences', verifyToken, getUserPreferences);
router.patch('/preferences', verifyToken, updateUserPreferences);
router.patch('/profile', verifyToken, updateCurrentUserName);
router.patch('/profile/avatar', verifyToken, updateCurrentUserAvatar);
router.delete('/account', verifyToken, deactivateCurrentUser);
router.delete('/:id', verifyToken, requireAdmin, adminDeactivateUser);
router.delete('/:id/purge', verifyToken, requireAdmin, adminPurgeUser);

export default router;
