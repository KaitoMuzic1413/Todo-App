import { lazy, Suspense, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Routes, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { Toaster } from 'sonner';
import { LayoutShell } from './components/LayoutShell';
import AuthLayout from './components/AuthLayout';
import { PageTransition } from './components/PageTransition';

const AboutPage = lazy(() => import('./pages/AboutPage'));
const HomePages = lazy(() => import('./pages/HomePage'));
const SignUpPage = lazy(() => import('./pages/Login/SignUpPage'));
const SignInPage = lazy(() => import('./pages/Login/SignInPage'));
const ForgotPasswordPage = lazy(() => import('./pages/Login/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/Login/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/Login/VerifyEmailPage'));
const PremiumPage = lazy(() => import('./pages/PremiumPage'));
const InviteCreatePage = lazy(() => import('./pages/InviteCreatePage'));
const NotFound = lazy(() => import('./pages/NotFound'));
const TrashPage = lazy(() => import('./pages/TrashPage'));
const ArchivePage = lazy(() => import('./pages/ArchivePage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const TimetablePage = lazy(() => import('./pages/TimetablePage'));
const FocusPage = lazy(() => import('./pages/FocusPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const LegalPoliciesPage = lazy(() => import('./pages/LegalPoliciesPage'));
const AdminNotificationsPage = lazy(() => import('./pages/AdminNotificationsPage'));
import DueTaskReminderWatcher from './components/DueTaskReminderWatcher';
import OfflineStatus from './components/OfflineStatus';
import PushOptInBanner from './components/PushOptInBanner';
import PushSubscriptionSync from './components/PushSubscriptionSync';
import { fetchCurrentUser } from './lib/api';
import { AUTH_CHANGED_EVENT, hasActiveAuthenticatedSession } from './lib/authSession';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 5,
    },
  },
});

const ProtectedRoute = () => {
  const location = useLocation();

  if (!hasActiveAuthenticatedSession()) {
    return <Navigate to='/signin' replace state={{ from: location }} />;
  }

  return <Outlet />;
};

const AdminRoute = ({ children }) => {
  const [access, setAccess] = useState('checking');

  useEffect(() => {
    let cancelled = false;

    fetchCurrentUser()
      .then(({ data }) => {
        if (cancelled) return;

        const currentUser = data?.user;
        if (!currentUser?._id) {
          setAccess('denied');
          return;
        }

        let storedUser = {};
        try {
          storedUser = JSON.parse(localStorage.getItem('todo-user') || '{}');
        } catch {
          // Replace invalid cached user data with the authenticated server response.
        }

        localStorage.setItem('todo-user', JSON.stringify({ ...storedUser, ...currentUser }));
        setAccess(currentUser.isAdmin ? 'allowed' : 'denied');
      })
      .catch(() => {
        if (!cancelled) setAccess('denied');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (access === 'checking') {
    return <div className='min-h-[40vh]' role='status' aria-label='Checking access' />;
  }

  return access === 'allowed' ? children : <Navigate to='/settings' replace />;
};

const RootRedirect = () => (
  <Navigate to={hasActiveAuthenticatedSession() ? '/dashboard' : '/signin'} replace />
);

const APP_CONTENT_PADDING_STYLE = { paddingTop: 'calc(5rem + env(safe-area-inset-top))' };

// Inner content containers live inside the keyed PageTransition (via <Routes>)
// so exiting and entering pages each keep their own layout while the sidebar
// outside <Routes> stays completely fixed.
const AppContentStage = () => (
  <div className='mx-auto max-w-6xl px-4 pb-8 sm:px-6' style={APP_CONTENT_PADDING_STYLE}>
    <Outlet />
  </div>
);

const AboutRoute = () => (
  hasActiveAuthenticatedSession() ? (
    <div className='mx-auto max-w-6xl px-4 pb-8 sm:px-6' style={APP_CONTENT_PADDING_STYLE}>
      <AboutPage />
    </div>
  ) : (
    <AuthLayout>
      <div className='w-full max-w-4xl'><AboutPage /></div>
    </AuthLayout>
  )
);

function App() {
  const location = useLocation();

  useEffect(() => {
    const clearUserCache = () => queryClient.clear();
    window.addEventListener(AUTH_CHANGED_EVENT, clearUserCache);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, clearUserCache);
  }, []);

  useEffect(() => {
    const blockDevToolsShortcuts = (event) => {
      const key = event.key.toLowerCase();
      const isDevToolsShortcut = event.key === 'F12'
        || ((event.ctrlKey || event.metaKey) && key === 'u')
        || (event.ctrlKey && event.shiftKey && ['i', 'j', 'c', 'k', 'm'].includes(key))
        || (event.metaKey && event.altKey && ['i', 'j', 'c'].includes(key));

      if (isDevToolsShortcut) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const blockContextMenu = (event) => event.preventDefault();

    document.addEventListener('keydown', blockDevToolsShortcuts, true);
    document.addEventListener('contextmenu', blockContextMenu, true);
    return () => {
      document.removeEventListener('keydown', blockDevToolsShortcuts, true);
      document.removeEventListener('contextmenu', blockContextMenu, true);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <DueTaskReminderWatcher />
      <PushSubscriptionSync />
      <OfflineStatus />
      <PushOptInBanner />
      <LayoutShell>
        <AnimatePresence mode='wait'>
          <PageTransition key={location.pathname}>
            <Suspense fallback={
              <div className='grid min-h-[50vh] place-items-center p-6' role='status' aria-live='polite'>
                <div className='flex items-center gap-3 rounded-3xl border border-slate-200/80 bg-white/90 px-5 py-4 text-sm font-medium text-slate-600 shadow-lg dark:border-slate-800 dark:bg-slate-950/90 dark:text-slate-300'>
                  <span className='h-5 w-5 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600 motion-reduce:animate-none' aria-hidden='true' />
                  Loading page…
                </div>
              </div>
            }>
              <Routes location={location}>
                <Route path='/' element={<RootRedirect />} />

                <Route path='/signin' element={<SignInPage />} />
                <Route path='/signup' element={<SignUpPage />} />
                <Route path='/forgot-password' element={<ForgotPasswordPage />} />
                <Route path='/reset-password' element={<ResetPasswordPage />} />
                <Route path='/verify-email' element={<VerifyEmailPage />} />
                <Route path='/policies/:policySlug' element={<LegalPoliciesPage />} />
                <Route path='/about' element={<AboutRoute />} />

                <Route element={<AppContentStage />}>
                  <Route element={<ProtectedRoute />}>
                    <Route path='/home' element={<HomePages />} />
                    <Route path='/calendar' element={<CalendarPage />} />
                    <Route path='/timetable' element={<TimetablePage />} />
                    <Route path='/focus' element={<FocusPage />} />
                    <Route path='/dashboard' element={<DashboardPage />} />
                    <Route path='/lists' element={<HomePages contentType='list' />} />
                    <Route path='/notes' element={<HomePages contentType='note' />} />
                    <Route path='/archive' element={<ArchivePage />} />
                    <Route path='/trash' element={<TrashPage />} />
                    <Route path='/settings' element={<SettingsPage />} />
                    <Route path='/premium' element={<PremiumPage />} />
                    <Route path='/admin/notifications' element={<AdminRoute><AdminNotificationsPage /></AdminRoute>} />
                    <Route path='/invite/create' element={<AdminRoute><InviteCreatePage /></AdminRoute>} />
                  </Route>
                </Route>

                <Route path='/404' element={<NotFound />} />
                <Route path='*' element={<NotFound />} />
              </Routes>
            </Suspense>
          </PageTransition>
        </AnimatePresence>
      </LayoutShell>
      <Toaster richColors position='top-right' />
    </QueryClientProvider>
  );
}

export default App;
