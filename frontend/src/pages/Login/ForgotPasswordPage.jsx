import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Eye, EyeOff, Mail } from 'lucide-react';
import { forgotPassword, resetPassword, verifyResetOtp } from '@/lib/api';
import AuthLayout from '@/components/AuthLayout';
import { useLanguage } from '@/lib/i18n';

const ForgotPasswordPage = () => {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const newPasswordInputRef = useRef(null);
  const [changeName, setChangeName] = useState(false);
  const [name, setName] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [codeVerified, setCodeVerified] = useState(false);
  const [passwordReset, setPasswordReset] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);

  useEffect(() => {
    if (!resendAvailableAt) return undefined;
    const updateCountdown = () => setResendSeconds(Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000)));
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 250);
    return () => window.clearInterval(timer);
  }, [resendAvailableAt]);

  useEffect(() => {
    const input = newPasswordInputRef.current;
    if (!input || !codeVerified || passwordReset) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [showNewPassword, codeVerified, passwordReset]);

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  // Show each step's action button only when its required fields are valid.
  const canShowSubmitButton = !codeSent
    ? isEmailValid
    : !codeVerified
      ? otp.trim().length === 6
      : newPassword.length >= 8 && (!changeName || Boolean(name.trim()));

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();

    if (loading || !canShowSubmitButton) return;

    setError('');
    setMessage('');

    try {
      setLoading(true);

      if (!codeSent) {
        const res = await forgotPassword(email.trim());
        setMessage(res?.data?.message || 'If an account exists for that email, a reset code will be sent shortly.');
        setCodeSent(true);
        setResendAvailableAt(Date.now() + 62 * 1000);
      } else if (!codeVerified) {
        const res = await verifyResetOtp(email.trim(), otp);
        setCodeVerified(true);
        setMessage(res?.data?.message || 'Code verified. You can now create a new password.');
      } else {
        if (changeName && !name.trim()) {
          setError(t.nameRequired || 'Enter your display name.');
          return;
        }
        const res = await resetPassword(email.trim(), otp, newPassword, changeName ? name.trim() : undefined);
        setMessage(res?.data?.message || 'Password updated successfully. Please sign in.');
        setPasswordReset(true);
        setOtp('');
        setNewPassword('');
      }
    } catch (err) {
      const errorMsg =
        err?.response?.data?.message ||
        err?.message ||
        'Something went wrong. Please try again.';
      setError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (loading || resendSeconds > 0 || Date.now() < resendAvailableAt) return;
    setError('');
    setMessage('');
    try {
      setLoading(true);
      const res = await forgotPassword(email.trim());
      setOtp('');
      setCodeVerified(false);
      setNewPassword('');
      setMessage(res?.data?.message || 'If an account exists for that email, a reset code will be sent shortly.');
      setResendAvailableAt(Date.now() + 62 * 1000);
    } catch (err) {
      setError(err?.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className='w-full max-w-md rounded-3xl border border-slate-200/80 bg-white/80 p-5 shadow-[0_30px_80px_rgba(15,23,42,0.12)] backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/80 sm:p-8'>
        <div className='mb-6 text-center'>
          <h1 className='text-3xl font-bold text-slate-900 dark:text-white'>
            Forgot Password
          </h1>
          <p className='mt-2 text-sm text-slate-500 dark:text-slate-300'>
            {passwordReset ? 'Your password has been updated.' : codeVerified ? 'Create a new password for your account.' : codeSent ? t.resetCodeSentPrompt : 'Enter your email address to receive a verification code.'}
          </p>
        </div>

        {!passwordReset ? (
        <form onSubmit={handleSubmit} className='space-y-4'>
          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            Email address
            <div className='relative mt-2'>
              <Mail className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                type='email'
                required
                disabled={loading || codeSent}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder='name@example.com'
                className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 pl-11 pr-3 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
              />
            </div>
          </label>

          {codeSent && !codeVerified ? (
            <div>
              <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
                Verification code
                <input
                  type='text'
                  required
                  disabled={loading}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode='numeric'
                  autoComplete='one-time-code'
                  maxLength={6}
                  placeholder='6-digit code'
                  className='mt-2 h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
                />
              </label>
              <p className='mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400'>{t.resetCodeDeliveryHelp}</p>
            </div>
          ) : null}

          {codeVerified && !passwordReset ? (
            <>
              <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
                New password
                <div className='relative mt-2'>
                  <input
                    ref={newPasswordInputRef}
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={20}
                    disabled={loading}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder='8-20 characters with letters and numbers'
                    className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 px-3 pr-12 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
                  />
                  <button
                    type='button'
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setShowNewPassword((visible) => !visible)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showNewPassword}
                    className='absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  >
                    {showNewPassword ? <EyeOff className='h-5 w-5' /> : <Eye className='h-5 w-5' />}
                  </button>
                </div>
              </label>
              <div className='space-y-3 rounded-3xl border border-slate-200 p-3 dark:border-slate-700'>
                <p className='text-sm font-medium text-slate-700 dark:text-slate-200'>{t.changeNameQuestion || 'Would you like to change your display name?'}</p>
                <label className='flex cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300'>
                  <input type='checkbox' checked={changeName} onChange={(event) => setChangeName(event.target.checked)} className='h-4 w-4 accent-violet-600' />
                  {t.changeName || 'Yes, update my name'}
                </label>
                {changeName ? (
                  <input
                    type='text'
                    required
                    maxLength={80}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={t.displayName || 'Display name'}
                    className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
                  />
                ) : null}
              </div>
            </>
          ) : null}

          {codeSent && !codeVerified ? (
            <div>
              <button type='button' disabled={loading || resendSeconds > 0} onClick={handleResendCode} className='text-sm font-medium text-violet-600 hover:underline disabled:opacity-50 dark:text-violet-400'>
                Resend verification code
              </button>
              {resendSeconds > 0 ? <p className='mt-1 text-xs text-slate-500 dark:text-slate-400'>{t.resendCodeIn.replace('{seconds}', String(resendSeconds))}</p> : null}
            </div>
          ) : null}

          {error ? <p role='alert' className='text-sm text-rose-500'>{error}</p> : null}
          {message ? (
            <p className='text-sm text-emerald-500'>{message}</p>
          ) : null}

          <div className='min-h-11'>
            <AnimatePresence initial={false} mode='wait'>
              {canShowSubmitButton ? (
                <motion.button
                  key={!codeSent ? 'send-code-submit' : codeVerified ? 'reset-password-submit' : 'verify-code-submit'}
                  type='submit'
                  disabled={loading}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className='inline-flex w-full items-center justify-center gap-2 rounded-3xl bg-gradient-to-r from-violet-500 to-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60'
                >
                  {loading ? (!codeSent ? 'Sending...' : codeVerified ? 'Updating...' : 'Verifying...') : (!codeSent ? 'Send Verification Code' : codeVerified ? 'Reset Password' : 'Verify Code')}
                </motion.button>
              ) : null}
            </AnimatePresence>
          </div>
        </form>
        ) : null}

        <div className='mt-6 text-center'>
          <Link
            to='/signin'
            className='inline-flex items-center gap-2 text-sm font-semibold text-violet-600 hover:underline dark:text-violet-400'
          >
            <ArrowLeft className='h-4 w-4' /> Back to Sign In
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
};

export default ForgotPasswordPage;
