import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarRange, X } from 'lucide-react';
import useTimetable from '@/hooks/useTimetable';
import { useLanguage } from '@/lib/i18n';
import { computeTimetable } from '@/lib/timetable';

const DISMISS_KEY = 'todo-timetable-banner-dismissed';

const TimetableCalendarBanner = ({ userId }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { timetable, isLoading } = useTimetable(userId);
  const [dismissed, setDismissed] = useState(
    () => (typeof window === 'undefined' ? false : localStorage.getItem(DISMISS_KEY) === 'true')
  );

  if (dismissed || isLoading || !userId) return null;

  const { settings } = timetable;
  const preview = computeTimetable(settings);
  const hasPeriods = preview.morning.some((slot) => slot.type === 'period')
    || preview.afternoon.some((slot) => slot.type === 'period');
  const isConfigured = hasPeriods && settings.studyDays.length > 0;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      // Ignore storage failures; the banner simply reappears next session.
    }
  };

  return (
    <div className='flex items-center gap-3 rounded-3xl border border-violet-200/80 bg-gradient-to-r from-violet-50 to-indigo-50 px-4 py-3 dark:border-violet-500/20 dark:from-violet-500/10 dark:to-indigo-500/10'>
      <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-md shadow-violet-500/25'>
        <CalendarRange className='h-5 w-5' />
      </span>
      <div className='min-w-0 flex-1'>
        <p className='text-sm font-extrabold text-slate-900 dark:text-white'>
          {isConfigured ? t.timetableBannerReadyTitle : t.timetableBannerEmptyTitle}
        </p>
        <p className='truncate text-xs text-slate-500 dark:text-slate-400'>
          {isConfigured ? t.timetableBannerReadyBody : t.timetableBannerEmptyBody}
        </p>
      </div>
      <button
        type='button'
        onClick={() => navigate('/timetable')}
        className='hidden shrink-0 rounded-3xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-violet-600/25 transition hover:from-violet-700 hover:to-indigo-700 sm:block'
      >
        {isConfigured ? t.timetableBannerOpen : t.timetableBannerCreate}
      </button>
      <button
        type='button'
        onClick={handleDismiss}
        className='flex h-8 w-8 shrink-0 items-center justify-center rounded-3xl text-slate-400 transition hover:bg-white/70 hover:text-slate-600 dark:hover:bg-slate-800'
        aria-label={t.close}
      >
        <X className='h-4 w-4' />
      </button>
    </div>
  );
};

export default TimetableCalendarBanner;
