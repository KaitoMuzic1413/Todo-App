import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion';
import {
  Archive,
  BarChart3,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  Cookie,
  FileText,
  Globe,
  Home,
  Mail,
  Moon,
  ShieldCheck,
  SunMedium,
  Timer,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { hasActiveAuthenticatedSession } from '@/lib/authSession';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import useScrollLock from '@/hooks/useScrollLock';
import { useSidebarSwipe } from '@/hooks/useSidebarSwipe';
import { BRAND_TRANSITION, COLLAPSED_SIDEBAR_WIDTH, SIDEBAR_TRANSITION, getExpandedSidebarWidth } from '@/lib/motionTransitions';
import AppSidebar, { SidebarAccountButton, SidebarNavButton, SidebarTooltip } from '@/components/AppSidebar';
import { useSidebarTooltip } from '@/hooks/useSidebarTooltip';
import NotificationCenter from '@/components/NotificationCenter';

const AUTH_PAGE_PATHS = ['/signin', '/signup', '/forgot-password', '/reset-password', '/verify-email'];

const getStoredUser = () => {
  if (typeof window === 'undefined') return null;

  try {
    const storedUser = localStorage.getItem('todo-user');
    return storedUser ? JSON.parse(storedUser) : null;
  } catch {
    return null;
  }
};

const NAV_ICONS = {
  '/about': Mail,
  '/home': Home,
  '/notes': FileText,
  '/lists': ClipboardList,
  '/archive': Archive,
  '/calendar': CalendarDays,
  '/timetable': CalendarRange,
  '/dashboard': BarChart3,
  '/focus': Timer,
  '/trash': Trash2,
};

const DefaultGuestAvatar = () => (
  <svg viewBox='0 0 40 40' className='h-full w-full bg-slate-200 dark:bg-slate-700' aria-hidden='true'>
    <circle cx='20' cy='15' r='6.5' fill='white' />
    <path d='M6.5 40c.9-8.6 6.3-13.5 13.5-13.5s12.6 4.9 13.5 13.5H6.5Z' fill='white' />
  </svg>
);

// Single persistent shell mounted around <Routes> in App.jsx. The sidebar frame,
// open/collapsed state, brand header and account footer never unmount on route
// changes; only the menu items morph in place (icons in collapsed mode, icons +
// labels in open mode) while page content transitions below it.
export function LayoutShell({ children, hideAccountPanel = false }) {
  const { setLanguage, toggleLanguage, t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const { pathname } = location;

  const [localDarkModeOverride, setLocalDarkModeOverride] = useState(null);
  // Default open on desktop so entering the app shows the expanded sidebar right
  // away (no open animation on first paint). Compact viewports keep the drawer
  // closed by default so it never covers content or locks scroll on arrival.
  const [isOpen, setIsOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1024
  );
  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const [viewportWidth, setViewportWidth] = useState(
    () => typeof window === 'undefined' ? 1280 : window.innerWidth
  );
  const sidebarWidth = useMotionValue(
    typeof window !== 'undefined' && window.innerWidth < 1024
      ? COLLAPSED_SIDEBAR_WIDTH
      : getExpandedSidebarWidth(typeof window === 'undefined' ? 1280 : window.innerWidth)
  );
  const shellRef = useRef(null);
  useScrollLock(isCompactViewport && (isOpen || isDragging));

  const [currentUser, setCurrentUser] = useState(getStoredUser);
  const { preferences, hasLoadedPreferences } = useUserPreferences(currentUser?._id);
  const { tooltip: hoverTooltip, showTooltip, hideTooltip } = useSidebarTooltip(isOpen);

  const isAuthenticated = hasActiveAuthenticatedSession();
  const isAuthSidebar = AUTH_PAGE_PATHS.includes(pathname) || !isAuthenticated;
  const storedDarkMode = typeof window === 'undefined' || localStorage.getItem('todo-theme') !== 'light';
  const darkMode = isAuthSidebar
    ? (localDarkModeOverride !== null ? localDarkModeOverride === 'dark' : storedDarkMode)
    : (hasLoadedPreferences ? preferences.theme === 'dark' : storedDarkMode);

  const renderedChildren = typeof children === 'function'
    ? children({ openSidebar: () => setIsOpen(true) })
    : children;

  useEffect(() => {
    const syncUser = () => setCurrentUser(getStoredUser());
    window.addEventListener('todo-auth-changed', syncUser);
    return () => window.removeEventListener('todo-auth-changed', syncUser);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('todo-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    if (hasLoadedPreferences && !isAuthSidebar) setLanguage(preferences.language);
  }, [hasLoadedPreferences, isAuthSidebar, preferences.language, setLanguage]);

  useEffect(() => {
    if (isAuthSidebar) {
      document.documentElement.dataset.accent = 'violet';
    } else if (hasLoadedPreferences) {
      document.documentElement.dataset.accent = preferences.accent;
    } else {
      document.documentElement.dataset.accent = localStorage.getItem('todo-accent') || 'violet';
    }
  }, [isAuthSidebar, hasLoadedPreferences, preferences.accent, pathname]);

  useEffect(() => {
    if (!['/signin', '/signup'].includes(pathname)) return undefined;

    const preventPageWheel = (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-policy-scroll-area], [data-sidebar-scroll-area]')) return;
      event.preventDefault();
    };

    document.addEventListener('wheel', preventPageWheel, { capture: true, passive: false });
    return () => document.removeEventListener('wheel', preventPageWheel, true);
  }, [pathname]);

  useEffect(() => {
    hideTooltip();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (isDragging) return undefined;
    const target = isOpen ? getExpandedSidebarWidth(viewportWidth) : COLLAPSED_SIDEBAR_WIDTH;
    const controls = animate(sidebarWidth, target, {
      ...SIDEBAR_TRANSITION,
      delay: isOpen ? 0 : BRAND_TRANSITION.duration,
    });
    return () => controls.stop();
  }, [isOpen, isDragging, sidebarWidth, viewportWidth]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 1023px)');
    const syncViewport = () => {
      setIsCompactViewport(mediaQuery.matches);
      setViewportWidth(window.innerWidth);
      if (mediaQuery.matches) setIsOpen(false);
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    mediaQuery.addEventListener('change', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      mediaQuery.removeEventListener('change', syncViewport);
    };
  }, []);

  const handleNotificationDrawerChange = useCallback((open) => {
    setIsNotificationDrawerOpen(open);
    if (open && typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      setIsOpen(false);
    }
  }, []);

  useSidebarSwipe({
    shellRef,
    sidebarWidth,
    isOpen,
    onOpenChange: setIsOpen,
    setIsDragging,
    disabled: isNotificationDrawerOpen && !isAuthSidebar,
    viewportWidth,
  });

  // Navigation keeps the sidebar fixed and preserves its open/collapsed state.
  const handleNavClick = (to) => {
    hideTooltip();
    if (location.pathname !== to) navigate(to);
  };

  const openSignIn = () => {
    hideTooltip();
    if (location.pathname !== '/signin') navigate('/signin');
    if (isCompactViewport) setIsOpen(false);
  };

  const navItems = [
    { name: t.contact, to: '/about' },
    ...(currentUser ? [
      { name: t.home, to: '/home' },
      { name: t.notes, to: '/notes' },
      { name: t.lists, to: '/lists' },
      { name: t.archive, to: '/archive' },
      { name: t.calendarTitle, to: '/calendar' },
      { name: t.timetableTitle, to: '/timetable' },
      { name: t.productivityDashboard, to: '/dashboard' },
      { name: t.focusMode, to: '/focus' },
      { name: t.trash, to: '/trash' },
    ] : []),
  ];

  const themeLabel = darkMode ? t.lightMode : t.darkMode;
  const languageLabel = `${t.language}: ${t.currentLanguageName}`;
  const signInLabel = t.signIn || 'Sign in';
  const guestAvatarLabel = `${signInLabel}: unknown`;

  const policies = [
    { to: '/policies/privacy', label: t.privacyPolicy, icon: ShieldCheck, iconKey: 'policy-shield' },
    { to: '/policies/terms', label: t.termsOfUse, icon: FileText, iconKey: 'policy-file' },
    { to: '/policies/cookies', label: t.cookiePolicy, icon: Cookie, iconKey: 'policy-cookie' },
  ];

  // Both guest and app menus use 40px rows in one 8px-gap list, so slot indices
  // 0..6 occupy identical coordinates in both modes (including collapsed mode).
  // Keying rows by slot index lets each icon morph straight into the next icon
  // in place instead of the whole sidebar tearing down and rebuilding.
  const guestSlots = [
    {
      type: 'nav',
      icon: Mail,
      iconKey: 'mail',
      label: t.contact,
      tooltipLabel: t.contact,
      isActive: pathname === '/about',
      onClick: () => handleNavClick('/about'),
    },
    {
      type: 'nav',
      icon: darkMode ? SunMedium : Moon,
      iconKey: darkMode ? 'sun-medium' : 'moon',
      label: themeLabel,
      tooltipLabel: themeLabel,
      isActive: false,
      onClick: () => { hideTooltip(); setLocalDarkModeOverride(!darkMode); },
    },
    {
      type: 'nav',
      icon: Globe,
      iconKey: 'globe',
      label: languageLabel,
      tooltipLabel: languageLabel,
      isActive: false,
      onClick: () => { hideTooltip(); toggleLanguage(); },
    },
    { type: 'header', label: t.publicPolicies },
    ...policies.map((policy) => ({
      type: 'nav',
      icon: policy.icon,
      iconKey: policy.iconKey,
      label: policy.label,
      tooltipLabel: policy.label,
      isActive: pathname === policy.to,
      onClick: () => handleNavClick(policy.to),
    })),
  ];

  const appSlots = navItems.map((item) => ({
    type: 'nav',
    icon: NAV_ICONS[item.to],
    iconKey: item.to,
    label: item.name,
    tooltipLabel: item.name,
    isActive: pathname === item.to,
    onClick: () => handleNavClick(item.to),
  }));

  const slots = isAuthSidebar ? guestSlots : appSlots;

  const userEmail = currentUser?.email || '';
  const displayName = currentUser?.name?.trim() || userEmail;
  const userInitial = displayName ? displayName.slice(0, 2).toUpperCase() : 'G';
  const avatarLabel = `${t.settings}${displayName ? `: ${displayName}` : ''}`;
  const showFooter = isAuthSidebar || (!hideAccountPanel && Boolean(currentUser));
  const isGuestFooter = isAuthSidebar || !currentUser;

  return (
    <div ref={shellRef} className='min-h-screen overflow-x-hidden bg-[#f5f7fb] text-slate-900 transition-colors duration-500 dark:bg-[#172136] dark:text-slate-50'>
      {!isAuthSidebar && currentUser?._id ? (
        <div
          className='fixed right-0 top-0 z-50 m-3'
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          <NotificationCenter
            key={currentUser._id}
            userId={currentUser._id}
            navigationOpen={isOpen}
            onDrawerOpenChange={handleNotificationDrawerChange}
          />
        </div>
      ) : null}

      <AppSidebar
        open={isOpen}
        onOpenChange={setIsOpen}
        width={sidebarWidth}
        isDragging={isDragging}
        compactViewport={isCompactViewport}
        viewportWidth={viewportWidth}
        onMouseLeave={hideTooltip}
        onToggleHover={hideTooltip}
        ariaLabel={t.openNavigation || 'Navigation'}
        toggleLabel={isOpen ? 'Collapse sidebar' : (t.openNavigation || 'Open navigation')}
        brandSubtitle={t.productivityHub}
        footer={showFooter ? (
          <SidebarAccountButton
            open={isOpen}
            width={sidebarWidth}
            name={isGuestFooter ? 'unknown' : displayName}
            subtitle={isGuestFooter ? signInLabel : t.settings}
            avatar={isGuestFooter ? <DefaultGuestAvatar /> : undefined}
            avatarKey={isGuestFooter ? 'guest-default' : undefined}
            avatarUrl={isGuestFooter ? undefined : currentUser.avatarUrl}
            fallback={isGuestFooter ? undefined : userInitial}
            isActive={!isGuestFooter && pathname === '/settings'}
            ariaLabel={isGuestFooter ? guestAvatarLabel : avatarLabel}
            onClick={isGuestFooter ? openSignIn : () => { hideTooltip(); handleNavClick('/settings'); }}
            onMouseEnter={(event) => showTooltip(event, isGuestFooter ? guestAvatarLabel : avatarLabel, true)}
            onMouseLeave={hideTooltip}
            onFocus={(event) => showTooltip(event, isGuestFooter ? guestAvatarLabel : avatarLabel, true)}
            onBlur={hideTooltip}
          />
        ) : null}
      >
        <AnimatePresence initial={false} mode='popLayout'>
          {slots.map((slot, index) => (
            <motion.div
              // Intentionally keyed by slot position so each row morphs in place.
              key={index}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.92 }}
              transition={SIDEBAR_TRANSITION}
              className='relative h-10'
            >
              <AnimatePresence initial={false}>
                {slot.type === 'header' ? (
                  <motion.div
                    key='policies-header'
                    initial={{ opacity: 0, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, filter: 'blur(4px)' }}
                    transition={SIDEBAR_TRANSITION}
                    className='absolute inset-0'
                  >
                    <motion.p
                      aria-hidden={!isOpen}
                      initial={false}
                      animate={{ opacity: isOpen ? 1 : 0, x: isOpen ? 0 : -8 }}
                      transition={SIDEBAR_TRANSITION}
                      className='pointer-events-none flex h-10 items-center overflow-hidden whitespace-nowrap border-t border-slate-200 px-3 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:border-slate-800'
                    >
                      {slot.label}
                    </motion.p>
                  </motion.div>
                ) : (
                  <motion.div
                    key='nav-button'
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.24 }}
                    className='absolute inset-0'
                  >
                    <SidebarNavButton
                      open={isOpen}
                      isActive={slot.isActive}
                      icon={slot.icon}
                      iconKey={slot.iconKey}
                      label={slot.label}
                      onClick={slot.onClick}
                      onMouseEnter={(event) => showTooltip(event, slot.tooltipLabel, true)}
                      onMouseLeave={hideTooltip}
                      onFocus={(event) => showTooltip(event, slot.tooltipLabel, true)}
                      onBlur={hideTooltip}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          ))}
        </AnimatePresence>
      </AppSidebar>

      <motion.main
        style={{
          marginLeft: isCompactViewport ? 0 : sidebarWidth,
          paddingLeft: isCompactViewport && !isAuthSidebar ? COLLAPSED_SIDEBAR_WIDTH : 0,
        }}
        className='relative min-h-screen min-w-0'
      >
        {renderedChildren}
      </motion.main>

      <SidebarTooltip tooltip={hoverTooltip} />
    </div>
  );
}
