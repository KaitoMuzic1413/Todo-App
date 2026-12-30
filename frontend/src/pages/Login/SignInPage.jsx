import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '@/lib/i18n';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowRight, LogIn, Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { loginWithEmail } from '@/lib/api';
import AuthLayout from '@/components/AuthLayout';
import PolicyConsentModal from '@/components/PolicyConsentModal';

const SignInPage = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [email, setEmail] = useState(() => sessionStorage.getItem('todo-auth-email') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [acceptedPolicies, setAcceptedPolicies] = useState(() => localStorage.getItem('todo-legal-accepted-version') === '2026-10-26');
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
    const safeUser = { ...(rawUser || {}) };
    delete safeUser.password;

    localStorage.setItem('todo-user', JSON.stringify(safeUser));

    if (safeUser?.email) {
      localStorage.setItem('todo-user-email', safeUser.email);
    }
    sessionStorage.removeItem('todo-auth-email');
    if (res.data?.token) {
      localStorage.setItem('token', res.data.token);
    }

    window.dispatchEvent(new Event('todo-auth-changed'));
    navigate('/dashboard', { replace: true });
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

      if (!response) {
        setError('Cannot reach the server. Check your connection and try again.');
        return;
      }

      if (response.status === 429) {
        setError(data?.message || 'Too many sign-in attempts. Please try again later.');
        return;
      }

      if (response.status >= 500) {
        setError(data?.message || 'The server could not complete sign-in. Please try again shortly.');
        return;
      }

      setError(data?.message || 'Invalid email or password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAcceptPolicies = () => {
    localStorage.setItem('todo-legal-accepted-version', '2026-10-26');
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
            Sign In
          </h1>
          <p className='mt-2 text-sm text-slate-500 dark:text-slate-300'>
            Welcome back! Please enter your details.
          </p>
        </div>

        <form id='signin-form' onSubmit={handleSubmit} className='space-y-4'>
          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            Email address
            <div className='relative mt-2'>
              <Mail className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                ref={emailInputRef}
                type='email'
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  sessionStorage.setItem('todo-auth-email', e.target.value);
                }}
                placeholder='name@example.com'
                className='h-12 w-full rounded-3xl border border-slate-200 bg-slate-50 pl-11 pr-3 text-sm text-slate-700 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/40'
              />
            </div>
          </label>

          <label className='block text-sm font-medium text-slate-700 dark:text-slate-200'>
            Password
            <div className='relative mt-2'>
              <Lock className='absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400' />
              <input
                ref={passwordInputRef}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder='Enter your password'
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
              Forgot password?
            </Link>
          </div>

          <p className='text-center text-xs leading-6 text-slate-500 dark:text-slate-400'>
            <Link to='/policies/privacy' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.privacyPolicy}</Link>
            {', '}
            <Link to='/policies/terms' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.termsOfUse}</Link>
            {t.policyAnd}
            <Link to='/policies/cookies' className='font-medium text-violet-600 underline underline-offset-2 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300'>{t.policyCookieLink}</Link>
          </p>

          <button
            type='submit'
            disabled={!isFormValid || isSubmitting}
            aria-disabled={!isFormValid || isSubmitting}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-3xl bg-gradient-to-r from-violet-500 to-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-accent transition-all ${!isFormValid || isSubmitting ? 'cursor-not-allowed opacity-40 grayscale' : 'cursor-pointer hover:-translate-y-0.5'}`}
          >
            {isSubmitting ? 'Signing in...' : 'Sign In'}
            <ArrowRight className='h-4 w-4' />
          </button>
        </form>

        <div className='mt-6 text-center text-sm text-slate-500 dark:text-slate-400'>
          Don't have an account?{' '}
          <Link
            to='/signup'
            className='font-semibold text-violet-600 hover:underline dark:text-violet-400'
          >
            Sign up
          </Link>
        </div>
      </div>
      <PolicyConsentModal open={showPolicyModal} onDecline={() => { setShowPolicyModal(false); setPendingLoginResponse(null); }} onAccept={handleAcceptPolicies} />
    </AuthLayout>
  );
};

export default SignInPage;
