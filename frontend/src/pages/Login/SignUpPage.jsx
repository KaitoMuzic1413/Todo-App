import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, UserPlus, Mail, Lock, Eye, EyeOff, CheckCircle2, UserRound } from 'lucide-react';
import { registerWithEmail } from '@/lib/api';
import { LEGAL_VERSION } from '@/lib/authSession';
import { useLanguage } from '@/lib/i18n';
import AuthLayout from '@/components/AuthLayout';
import PolicyConsentModal from '@/components/PolicyConsentModal';

const validatePassword = (pwd) => /^(?=.*[a-zA-Z])(?=.*\d)[a-zA-Z0-9]{8,20}$/.test(pwd);

const SignUpPage = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [email, setEmail] = useState(() => sessionStorage.getItem('todo-auth-email') || '');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [acceptedPolicies, setAcceptedPolicies] = useState(() => localStorage.getItem('todo-legal-accepted-version') === LEGAL_VERSION);
  const [showPolicyConsent, setShowPolicyConsent] = useState(false);
  const [pendingRegistration, setPendingRegistration] = useState(null);

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  // Only show the Sign Up button once email is valid (like sign in) and password has >= 8 characters.
  const canShowSubmitButton = isEmailValid && password.length >= 8;

  const performRegistration = async ({ email: trimmedEmail, password: registrationPassword, name: displayName }) => {
    try {
      setIsSubmitting(true);
      const response = await registerWithEmail(trimmedEmail, registrationPassword, displayName);

      if (response.data?.verificationRequired) {
        sessionStorage.setItem('todo-auth-email', trimmedEmail);
        setSuccessMessage(t.accountCreatedVerify);
        navigate(`/verify-email?email=${encodeURIComponent(trimmedEmail)}`);
        return;
      }

      setSuccessMessage(t.accountCreatedRedirect);
      navigate('/signin', { replace: true });
    } catch (requestError) {
      if (
        requestError?.response?.status === 409 ||
        requestError?.response?.data?.exists
      ) {
        sessionStorage.setItem('todo-auth-email', trimmedEmail);
        navigate('/signin', { replace: true });
        return;
      }
      setError(requestError?.response?.data?.message || t.registerFailed);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!canShowSubmitButton || isSubmitting || successMessage) return;
    setError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();
    const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

    if (!isValidEmail) {
      setError(t.invalidEmail);
      return;
    }

    if (!validatePassword(password)) {
      setError(t.passwordRuleError);
      return;
    }

    const payload = { email: trimmedEmail, password, name: name.trim() };
    if (!acceptedPolicies) {
      setPendingRegistration(payload);
      setShowPolicyConsent(true);
      return;
    }

    void performRegistration(payload);
  };

  const handleAcceptPolicies = () => {
    localStorage.setItem('todo-legal-accepted-version', LEGAL_VERSION);
    setAcceptedPolicies(true);
    setShowPolicyConsent(false);

    if (pendingRegistration) {
      const payload = pendingRegistration;
      setPendingRegistration(null);
      void performRegistration(payload);
    }
  };

  return (
    <AuthLayout>
      <div className='w-full max-w-md rounded-3xl border border-violet-200/70 bg-white/85 p-5 shadow-accent-ring backdrop-blur-sm dark:border-violet-500/20 dark:bg-slate-900/85 dark:shadow-accent-ring sm:p-8'>
        <div className='mb-6 text-center'>
          <div className='mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-200'>
            <UserPlus className='h-8 w-8' />
          </div>
          <h1 className='mt-5 text-3xl font-bold text-slate-900 dark:text-white'>
            {t.signUpTitle}
          </h1>
          <p className='mt-2 text-sm text-slate-500 dark:text-slate-300'>
            {t.signUpWelcome}
          </p>
        </div>

        <form id='signup-form' onSubmit={handleSubmit} className='space-y-4'>
          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            {t.displayNameOptional}
            <div className='relative mt-2'>
              <UserRound className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                type='text'
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete='name'
                maxLength={80}
                placeholder={t.displayName}
                disabled={Boolean(successMessage)}
                className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 pl-11 pr-3 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
              />
            </div>
          </label>
          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            {t.emailAddress}
            <div className='relative mt-2'>
              <Mail className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                type='email'
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete='email'
                placeholder={t.emailPlaceholder}
                disabled={Boolean(successMessage)}
                className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 pl-11 pr-3 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
              />
            </div>
          </label>

          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            {t.password}
            <div className='relative mt-2'>
              <Lock className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete='new-password'
                placeholder={t.newPasswordPlaceholder}
                disabled={Boolean(successMessage)}
                className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 pl-11 pr-11 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
              />
              <button
                type='button'
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? t.hidePassword : t.showPassword}
                className='absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
              >
                {showPassword ? <EyeOff className='h-5 w-5' /> : <Eye className='h-5 w-5' />}
              </button>
            </div>
            <p className='mt-1 text-xs text-slate-400 dark:text-slate-400'>
              {t.passwordRuleHint}
            </p>
          </label>

          <p className='text-center text-xs leading-6 text-slate-500 dark:text-slate-400'>
            <Link to='/policies/privacy' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.privacyPolicy}</Link>
            {t.listSeparator}
            <Link to='/policies/terms' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.termsOfUse}</Link>
            {t.listJoiner}
            <Link to='/policies/cookies' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.cookieStoragePolicy}</Link>
          </p>

          {error ? <p role='alert' className='text-sm text-rose-500'>{error}</p> : null}

          {successMessage ? (
            <div className='flex items-center gap-2 rounded-3xl bg-emerald-500/10 p-3 text-sm text-emerald-600 dark:text-emerald-400'>
              <CheckCircle2 className='h-5 w-5 flex-shrink-0' />
              <span>{successMessage}</span>
            </div>
          ) : null}

          <div className='min-h-11'>
            <AnimatePresence initial={false}>
              {canShowSubmitButton ? (
                <motion.button
                  key='signup-submit'
                  type='submit'
                  disabled={isSubmitting || Boolean(successMessage)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className='inline-flex w-full items-center justify-center gap-2 rounded-3xl bg-gradient-to-r from-violet-500 to-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-accent transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60'
                >
                  {isSubmitting
                    ? t.creatingAccount
                    : successMessage
                    ? t.redirecting
                    : t.signUpSubmit}
                  <ArrowRight className='h-4 w-4' />
                </motion.button>
              ) : null}
            </AnimatePresence>
          </div>
        </form>

        <div className='mt-6 text-center text-sm text-slate-500 dark:text-slate-400'>
          {t.haveAccountQuestion}{' '}
          <Link
            to='/signin'
            className='font-semibold text-violet-600 hover:underline dark:text-violet-400'
          >
            {t.signIn}
          </Link>
        </div>
      </div>
      <PolicyConsentModal open={showPolicyConsent} onDecline={() => { setShowPolicyConsent(false); setPendingRegistration(null); }} onAccept={handleAcceptPolicies} />
    </AuthLayout>
  );
};

export default SignUpPage;
