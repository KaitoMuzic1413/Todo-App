import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '@/lib/i18n';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { ArrowRight, LogIn, Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { loginWithEmail, restoreAccount } from '@/lib/api';
import { LEGAL_VERSION, storeSession } from '@/lib/authSession';
import AuthLayout from '@/components/AuthLayout';
import PolicyConsentModal from '@/components/PolicyConsentModal';

const PUBLIC_ROUTES = new Set(['/signin', '/signup', '/forgot-password', '/reset-password', '/verify-email']);

const getPostLoginTarget = (location) => {
  const fromPath = location.state?.from?.pathname;
  const fromSearch = location.state?.from?.search || '';
  const queryFrom = new URLSearchParams(location.search).get('from');
  const requested = queryFrom || fromPath;

  if (typeof requested !== 'string' || !requested.startsWith('/') || requested.startsWith('//')) {
    return '/dashboard';
  }

  const pathname = requested.split('?')[0];
  if (PUBLIC_ROUTES.has(pathname)) return '/dashboard';

  const hasQuery = requested.includes('?');
  return `${requested}${!hasQuery && fromSearch && requested === fromPath ? fromSearch : ''}`;
};

const SignInPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();
  const [email, setEmail] = useState(() => sessionStorage.getItem('todo-auth-email') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [acceptedPolicies, setAcceptedPolicies] = useState(() => localStorage.getItem('todo-legal-accepted-version') === LEGAL_VERSION);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [pendingLoginResponse, setPendingLoginResponse] = useState(null);
  const isFormValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && password.length > 0;

  // Browsers and password managers often autofill on page load without firing
  // React's onChange. Keep React state in sync with the DOM so Sign In is enabled
  // right away, without requiring a click into the password field.
  useEffect(() => {
    const syncAutofilledValues = () => {
      const emailValue = emailInputRef.current?.value ?? '';
      const passwordValue = passwordInputRef.current?.value ?? '';
      setEmail((current) => {
        if (current === emailValue) return current;
        sessionStorage.setItem('todo-auth-email', emailValue);
        return emailValue;
      });
      setPassword((current) => (current === passwordValue ? current : passwordValue));
    };

    const frameId = requestAnimationFrame(syncAutofilledValues);
    const pollId = window.setInterval(syncAutofilledValues, 250);
    const stopId = window.setTimeout(() => window.clearInterval(pollId), 10000);
    const inputs = [emailInputRef.current, passwordInputRef.current].filter(Boolean);
    inputs.forEach((input) => {
      input.addEventListener('change', syncAutofilledValues);
      input.addEventListener('animationstart', syncAutofilledValues);
    });
    window.addEventListener('pageshow', syncAutofilledValues);
    window.addEventListener('focus', syncAutofilledValues);

    return () => {
      cancelAnimationFrame(frameId);
      window.clearInterval(pollId);
      window.clearTimeout(stopId);
      inputs.forEach((input) => {
        input.removeEventListener('change', syncAutofilledValues);
        input.removeEventListener('animationstart', syncAutofilledValues);
      });
      window.removeEventListener('pageshow', syncAutofilledValues);
      window.removeEventListener('focus', syncAutofilledValues);
    };
  }, []);

  const completeLogin = (res) => {
    const rawUser = res.data?.user || res.data;
    storeSession({ token: res.data?.token, user: rawUser });
    navigate(getPostLoginTarget(location), { replace: true });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || !password) {
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await loginWithEmail(trimmedEmail, password);

      // Only show the policy popup after the server confirms the credentials.
      if (!acceptedPolicies) {
        setPendingLoginResponse(res);
        setShowPolicyModal(true);
        return;
      }

      completeLogin(res);
    } catch (requestError) {
      const response = requestError?.response;
      const data = response?.data;

      if (data?.code === 'EMAIL_NOT_VERIFIED') {
        sessionStorage.setItem('todo-auth-email', trimmedEmail);
        navigate(`/verify-email?email=${encodeURIComponent(trimmedEmail)}`);
        return;
      }

      if (data?.code === 'ACCOUNT_DEACTIVATED' && data?.canRestore) {
        try {
          const res = await restoreAccount(trimmedEmail, password);
          if (!acceptedPolicies) {
            setPendingLoginResponse(res);
            setShowPolicyModal(true);
            return;
          }
          completeLogin(res);
        } catch (restoreError) {
          setError(restoreError?.response?.data?.message || t.restoreAccountFailed);
        }
        return;
      }

      if (!response) {
        setError(t.networkError);
        return;
      }

      if (response.status === 429) {
        setError(data?.message || t.tooManyAttempts);
        return;
      }

      if (response.status >= 500) {
        setError(data?.message || t.signInServerError);
        return;
      }

      setError(data?.message || t.invalidCredentials);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAcceptPolicies = () => {
    localStorage.setItem('todo-legal-accepted-version', LEGAL_VERSION);
    setAcceptedPolicies(true);
    setShowPolicyModal(false);

    if (pendingLoginResponse) {
      const response = pendingLoginResponse;
      setPendingLoginResponse(null);
      completeLogin(response);
    }
  };

  return (
    <AuthLayout>
      <div className='w-full max-w-md rounded-3xl border border-violet-200/70 bg-white/85 p-5 shadow-accent-ring backdrop-blur-sm dark:border-violet-500/20 dark:bg-slate-900/85 dark:shadow-accent-ring sm:p-8'>
        <div className='mb-6 text-center'>
          <div className='mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-200'>
            <LogIn className='h-8 w-8' />
          </div>
          <h1 className='mt-5 text-3xl font-bold text-slate-900 dark:text-white'>
            {t.signInTitle}
          </h1>
          <p className='mt-2 text-sm text-slate-500 dark:text-slate-300'>
            {t.signInWelcome}
          </p>
        </div>

        {location.state?.accountDeactivated ? (
          <div role='status' className='mb-4 rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'>
            <p className='font-semibold'>{t.restoreAccount}</p>
            <p className='mt-1 leading-6'>{t.restoreAccountDescription}</p>
          </div>
        ) : null}

        <form id='signin-form' onSubmit={handleSubmit} className='space-y-4'>
          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            {t.emailAddress}
            <div className='relative mt-2'>
              <Mail className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                ref={emailInputRef}
                type='email'
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete='email'
                placeholder={t.emailPlaceholder}
                className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 pl-11 pr-3 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
              />
            </div>
          </label>

          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            {t.password}
            <div className='relative mt-2'>
              <Lock className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                ref={passwordInputRef}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete='current-password'
                placeholder={t.passwordPlaceholder}
                className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 pl-11 pr-11 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
              />
              <button
                type='button'
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  const input = passwordInputRef.current;
                  const cursorPosition = input?.selectionStart ?? password.length;
                  setShowPassword((visible) => !visible);
                  requestAnimationFrame(() => {
                    if (!input) return;
                    input.focus();
                    input.setSelectionRange(cursorPosition, cursorPosition);
                  });
                }}
                aria-label={showPassword ? t.hidePassword : t.showPassword}
                className='absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
              >
                {showPassword ? <EyeOff className='h-5 w-5' /> : <Eye className='h-5 w-5' />}
              </button>
            </div>
          </label>

          <div className='flex min-h-5 items-center justify-between gap-3 pt-1'>
            <div className='min-w-0 flex-1'>
              {error ? <p role='alert' className='text-xs leading-5 text-rose-500'>{error}</p> : null}
            </div>
            <Link
              to='/forgot-password'
              className='shrink-0 text-xs font-medium text-violet-600 hover:underline dark:text-violet-400'
            >
              {t.forgotPassword}
            </Link>
          </div>

          <p className='text-center text-xs leading-6 text-slate-500 dark:text-slate-400'>
            <Link to='/policies/privacy' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.privacyPolicy}</Link>
            {t.listSeparator}
            <Link to='/policies/terms' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.termsOfUse}</Link>
            {t.listJoiner}
            <Link to='/policies/cookies' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.cookieStoragePolicy}</Link>
          </p>

          <button
            type='submit'
            disabled={!isFormValid || isSubmitting}
            aria-disabled={!isFormValid || isSubmitting}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-3xl bg-gradient-to-r from-violet-500 to-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-accent transition-all ${!isFormValid || isSubmitting ? 'cursor-not-allowed opacity-40 grayscale' : 'cursor-pointer hover:-translate-y-0.5'}`}
          >
            {isSubmitting ? t.signingIn : t.signInSubmit}
            <ArrowRight className='h-4 w-4' />
          </button>
        </form>

        <div className='mt-6 text-center text-sm text-slate-500 dark:text-slate-400'>
          {t.noAccountQuestion}{' '}
          <Link
            to='/signup'
            className='font-semibold text-violet-600 hover:underline dark:text-violet-400'
          >
            {t.signUp}
          </Link>
        </div>
      </div>
      <PolicyConsentModal open={showPolicyModal} onDecline={() => { setShowPolicyModal(false); setPendingLoginResponse(null); }} onAccept={handleAcceptPolicies} />
    </AuthLayout>
  );
};

export default SignInPage;
