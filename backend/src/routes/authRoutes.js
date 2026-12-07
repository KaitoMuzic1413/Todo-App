import express from 'express';
import {
  changePassword,
  forgotPassword,
  login,
  logout,
  refreshSession,
  register,
  restoreAccount,
  resendVerificationEmail,
  resetPassword,
  verifyEmail,
  verifyResetOtp,
} from '../controllers/authControllers.js';
import verifyToken from '../middleware/authMiddleware.js';
import {
  authRateLimiter,
  emailVerificationRateLimiter,
  loginRateLimiter,
  logoutRateLimiter,
  passwordResetRateLimiter,
  verifyEmailRateLimiter,
} from '../middleware/rateLimit.js';

const router = express.Router();

router.post('/register', authRateLimiter, register);
router.post('/login', loginRateLimiter, login);
router.post('/restore-account', loginRateLimiter, restoreAccount);
router.post('/logout', logoutRateLimiter, logout);
router.post('/refresh', authRateLimiter, refreshSession);
router.post('/forgot-password', passwordResetRateLimiter, forgotPassword);
router.post('/verify-reset-otp', authRateLimiter, verifyResetOtp);
router.post('/reset-password', passwordResetRateLimiter, resetPassword);
<<<<<<< HEAD
router.get('/verify-email', verifyEmailRateLimiter, verifyEmail);
router.post('/verify-email', verifyEmailRateLimiter, verifyEmail);
=======
router.post('/change-password', authRateLimiter, verifyToken, changePassword);
router.get('/verify-email', verifyEmail);
router.post('/verify-email', authRateLimiter, verifyEmail);
>>>>>>> feature/calendar-recurring-tasks
router.post('/resend-verification', emailVerificationRateLimiter, resendVerificationEmail);

export default router;
