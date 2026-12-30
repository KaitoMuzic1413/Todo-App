import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  BRAND_TRANSITION,
  COLLAPSED_SIDEBAR_WIDTH,
  SIDEBAR_TRANSITION,
  getExpandedSidebarWidth,
} from '@/lib/motionTransitions';

export const SidebarTooltip = ({ tooltip }) => (
  tooltip && typeof document !== 'undefined'
    ? createPortal(
        <div
          role='tooltip'
          className='pointer-events-none fixed z-[80] -translate-y-1/2 whitespace-nowrap rounded-3xl border border-violet-200/80 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-lg backdrop-blur-md dark:border-violet-500/30 dark:bg-slate-900/95 dark:text-slate-100'
          style={{ top: tooltip.top, left: tooltip.left }}
        >
          {tooltip.label}
        </div>,
        document.body
      )
    : null
);

const ICON_MORPH_TRANSITION = { duration: 0.28, ease: [0.42, 0, 0.58, 1] };

// Identical nav row for every sidebar (app, auth, public pages).
// Icons morph in place keyed by `iconKey` so the effect is identical whether
// the sidebar is collapsed (icon-only) or expanded (icon + label).
export const SidebarNavButton = ({
  open,
  isActive = false,
  icon: Icon,
  iconKey,
  label,
  ariaLabel,
  onClick,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
}) => {
  const resolvedIconKey = iconKey || label || Icon?.displayName || 'icon';

  return (
    <motion.button
      type='button'
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      aria-current={isActive ? 'page' : undefined}
      aria-label={ariaLabel || label}
      className={`relative flex h-10 w-full cursor-pointer items-center rounded-3xl transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/25 ${
        isActive
          ? 'text-violet-700 dark:text-violet-200'
          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900'
      }`}
    >
      {isActive ? (
        <motion.span
          layoutId='sidebar-active-item'
          aria-hidden='true'
          className='absolute inset-0 rounded-3xl bg-violet-100 dark:bg-violet-500/15'
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        />
      ) : null}
      <span className='relative z-10 ml-[6px] flex h-10 w-10 shrink-0 items-center justify-center'>
        <span className='relative flex h-5 w-5 items-center justify-center'>
          <AnimatePresence initial={false}>
            <motion.span
              key={resolvedIconKey}
              initial={{ opacity: 0, scale: 0.4, rotate: -30, filter: 'blur(4px)' }}
              animate={{ opacity: 1, scale: 1, rotate: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.4, rotate: 30, filter: 'blur(4px)' }}
              transition={ICON_MORPH_TRANSITION}
              className='absolute inset-0 flex items-center justify-center'
            >
              {Icon ? <Icon className='h-5 w-5' aria-hidden='true' /> : null}
            </motion.span>
          </AnimatePresence>
        </span>
      </span>
      <motion.span
        aria-hidden={!open}
        initial={false}
        animate={{ opacity: open ? 1 : 0, x: open ? 0 : -8 }}
        transition={SIDEBAR_TRANSITION}
        className='pointer-events-none absolute left-12 right-10 z-10 overflow-hidden whitespace-nowrap text-left'
      >
        <AnimatePresence mode='wait' initial={false}>
          <motion.span
            key={label}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.42, 0, 0.58, 1] }}
            className='block truncate'
          >
            {label}
          </motion.span>
        </AnimatePresence>
      </motion.span>
      <motion.span
        aria-hidden={!open}
        initial={false}
        animate={{ opacity: open ? 1 : 0, x: open ? 0 : -8 }}
        transition={SIDEBAR_TRANSITION}
        className='pointer-events-none absolute right-0 z-10 flex h-10 w-10 items-center justify-center'
      >
        <ChevronRight className='h-5 w-5 text-slate-400' />
      </motion.span>
    </motion.button>
  );
};

export const SidebarAccountButton = ({
  open,
  width,
  name,
  subtitle,
  avatarUrl,
  fallback,
  avatar,
  avatarKey,
  isActive = false,
  ariaLabel,
  onClick,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
}) => {
  const accountPanelWidth = useTransform(width, (value) => Math.max(52, value - 32));
  const avatarContentKey = avatarKey || (avatarUrl || (fallback ? `fallback-${fallback}` : 'custom-avatar'));

  return (
    <motion.button
      style={{ width: accountPanelWidth }}
      type='button'
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      aria-label={ariaLabel || name}
      className={`group relative flex h-[52px] shrink-0 cursor-pointer items-center rounded-3xl pl-[6px] pr-0 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/30 ${
        isActive
          ? 'bg-violet-100/90 ring-2 ring-violet-500/70 dark:bg-violet-500/20'
          : 'bg-violet-50/80 ring-1 ring-violet-200/80 hover:bg-violet-100/70 dark:bg-violet-500/10 dark:ring-violet-500/20 dark:hover:bg-violet-500/20'
      }`}
    >
      <span className='relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-3xl border border-white/80 bg-white/70 p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900/70'>
        <span className='relative flex h-full w-full items-center justify-center overflow-hidden rounded-3xl'>
          <AnimatePresence initial={false}>
            <motion.span
              key={avatarContentKey}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.24, ease: [0.42, 0, 0.58, 1] }}
              className='absolute inset-0 flex items-center justify-center'
            >
              {avatar || (avatarUrl ? (
                <img src={avatarUrl} alt='' draggable={false} onDragStart={(event) => event.preventDefault()} className='h-full w-full select-none object-cover transition-opacity group-hover:opacity-80 [-webkit-touch-callout:none] [-webkit-user-drag:none]' />
              ) : (
                <span className='flex h-full w-full items-center justify-center rounded-3xl bg-gradient-to-br from-violet-500 to-indigo-500 text-xs font-bold text-white transition-opacity group-hover:opacity-80'>
                  {fallback}
                </span>
              ))}
            </motion.span>
          </AnimatePresence>
        </span>
      </span>
      <motion.span
        aria-hidden={!open}
        initial={false}
        animate={{
          opacity: open ? 1 : 0,
          x: open ? 0 : -8,
        }}
        transition={SIDEBAR_TRANSITION}
        className='pointer-events-none absolute left-12 right-10 z-10 min-w-0 overflow-hidden'
      >
        <AnimatePresence mode='wait' initial={false}>
          <motion.span
            key={`${name}-${subtitle || ''}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.42, 0, 0.58, 1] }}
            className='block'
          >
            <span className='block truncate text-sm font-semibold text-slate-800 dark:text-slate-100'>{name}</span>
            {subtitle ? <span className='block truncate text-[11px] text-slate-500 dark:text-slate-400'>{subtitle}</span> : null}
          </motion.span>
        </AnimatePresence>
      </motion.span>
      <motion.span
        aria-hidden={!open}
        initial={false}
        animate={{
          opacity: open ? 1 : 0,
          x: open ? 0 : -8,
        }}
        transition={SIDEBAR_TRANSITION}
        className='pointer-events-none absolute right-0 z-10 flex h-12 w-10 items-center justify-center'
      >
        <ChevronRight className='h-5 w-5 text-violet-500 dark:text-violet-300' />
      </motion.span>
    </motion.button>
  );
};

// Single sidebar frame shared by the app shell and the public/auth pages:
// collapsed rail <-> expanded panel with identical sizing, styling and easing.
const AppSidebar = ({
  open,
  onOpenChange,
  children,
  footer = null,
  compactViewport = false,
  viewportWidth,
  width: externalWidth,
  isDragging = false,
  onMouseLeave,
  onToggleHover,
  ariaLabel,
  toggleLabel,
  brandSubtitle,
}) => {
  const internalWidth = useMotionValue(COLLAPSED_SIDEBAR_WIDTH);
  const sidebarWidth = externalWidth ?? internalWidth;
  const sidebarToggleRight = useTransform(sidebarWidth, (width) => {
    const expandedWidth = getExpandedSidebarWidth(viewportWidth);
    const progress = Math.max(
      0,
      Math.min(1, (width - COLLAPSED_SIDEBAR_WIDTH) / (expandedWidth - COLLAPSED_SIDEBAR_WIDTH))
    );
    return 22 - (6 * progress);
  });
  const [toggleTooltip, setToggleTooltip] = useState(null);

  useEffect(() => {
    if (externalWidth || isDragging) return undefined;
    const target = open ? getExpandedSidebarWidth(viewportWidth) : COLLAPSED_SIDEBAR_WIDTH;
    const controls = animate(sidebarWidth, target, {
      ...SIDEBAR_TRANSITION,
      delay: open ? 0 : BRAND_TRANSITION.duration,
    });
    return () => controls.stop();
  }, [externalWidth, open, isDragging, sidebarWidth, viewportWidth]);

  const showToggleTooltip = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setToggleTooltip({ label: toggleLabel, top: rect.top + rect.height / 2, left: rect.right + 12 });
  };

  return (
    <>
      <AnimatePresence>
        {open && compactViewport ? (
          <motion.div
            key='backdrop'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SIDEBAR_TRANSITION}
            className='fixed inset-0 z-20 bg-slate-950/40 backdrop-blur-none md:backdrop-blur-xs'
            onClick={() => onOpenChange(false)}
            aria-hidden='true'
          />
        ) : null}
      </AnimatePresence>

      <motion.aside
        initial={false}
        role='navigation'
        aria-label={ariaLabel}
        onMouseLeave={onMouseLeave}
        className='fixed left-0 top-0 z-30 flex h-[100dvh] min-h-0 flex-col overflow-hidden rounded-r-3xl border-r border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-950/95 md:bg-white/80 md:backdrop-blur-xl md:dark:bg-slate-950/80'
        style={{ width: sidebarWidth, touchAction: 'none' }}
      >
        <div className='relative flex h-[104px] shrink-0 items-center border-b border-slate-200/80 bg-white/60 dark:border-slate-800 dark:bg-slate-950/60'>
          <motion.div
            initial={false}
            animate={{
              opacity: open ? 1 : 0,
              y: open ? 0 : -84,
              filter: open ? 'blur(0px)' : 'blur(8px)',
            }}
            transition={{
              ...BRAND_TRANSITION,
              delay: open ? SIDEBAR_TRANSITION.duration : 0,
            }}
            aria-hidden={!open}
            className='pointer-events-none absolute left-4 top-1/2 flex -translate-y-1/2 items-center gap-3 rounded-3xl border border-violet-200/80 bg-violet-50/70 px-3 py-3 shadow-sm dark:border-violet-500/20 dark:bg-violet-500/10'
          >
            <span
              draggable={false}
              onDragStart={(event) => event.preventDefault()}
              className='select-none rounded-3xl bg-gradient-to-br from-violet-400 via-violet-600 to-violet-800 p-[2px] shadow-md shadow-violet-500/20'
            >
              <img
                src='/Logo.jpg'
                alt='Redhat logo'
                draggable={false}
                onDragStart={(event) => event.preventDefault()}
                className='pointer-events-none h-12 w-12 select-none rounded-3xl border border-white/70 object-cover [-webkit-touch-callout:none] [-webkit-user-drag:none] dark:border-slate-900'
              />
            </span>
            <div className='min-w-0'>
              <p className='truncate text-xl font-bold tracking-tight text-slate-900 dark:text-white'>Redhat</p>
              <p className='text-xs text-slate-500 dark:text-slate-400'>{brandSubtitle}</p>
            </div>
          </motion.div>

          <motion.button
            style={{ right: sidebarToggleRight }}
            type='button'
            onClick={() => { setToggleTooltip(null); onOpenChange(!open); }}
            onMouseEnter={(event) => { onToggleHover?.(); showToggleTooltip(event); }}
            onMouseLeave={() => setToggleTooltip(null)}
            onFocus={(event) => { onToggleHover?.(); showToggleTooltip(event); }}
            onBlur={() => setToggleTooltip(null)}
            aria-label={toggleLabel}
            className='absolute top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 shrink-0 cursor-pointer items-center justify-center rounded-3xl border border-violet-300/70 bg-white/85 text-violet-700 shadow-md transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/25 dark:border-violet-500/30 dark:bg-slate-900/85 dark:text-violet-200 dark:hover:bg-violet-500/10'
          >
            {open ? <ChevronLeft className='h-5 w-5' /> : <ChevronRight className='h-5 w-5' />}
          </motion.button>
        </div>

        <div
          data-sidebar-scroll-area='true'
          className='sidebar-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-5 [overscroll-behavior:contain]'
          style={{ touchAction: 'pan-y' }}
        >
          <nav className='flex flex-col gap-2'>{children}</nav>
        </div>

        {footer ? (
          <div className='mt-auto flex shrink-0 justify-start px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3'>
            {footer}
          </div>
        ) : null}
      </motion.aside>

      <SidebarTooltip tooltip={toggleTooltip} />
    </>
  );
};

export default AppSidebar;
