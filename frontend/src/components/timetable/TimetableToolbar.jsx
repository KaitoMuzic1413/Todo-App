import { CalendarDays, ChevronLeft, ChevronRight, Copy, Plus, Settings2 } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { getWeekDays } from '@/lib/timetable';

const TimetableToolbar = ({
  weekStart,
  onPrevWeek,
  onNextWeek,
  onToday,
  onConfigure,
  onAddSubject,
  onCopyDay,
  canAddSubject = true,
  canCopyDay = false,
}) => {
  const { t, language } = useLanguage();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';

  const days = getWeekDays(weekStart);
  const first = days[0].date;
  const last = days[days.length - 1].date;
  const rangeLabel = `${new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short' }).format(first)} – ${new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', year: 'numeric' }).format(last)}`;

  return (
    <div className='flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'>
      <div className='flex items-center gap-2'>
        <button
          type='button'
          onClick={onPrevWeek}
          className='flex h-9 w-9 items-center justify-center rounded-3xl border border-slate-200 bg-white text-slate-500 transition hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          aria-label={t.previousWeek}
        >
          <ChevronLeft className='h-4 w-4' />
        </button>
        <button
          type='button'
          onClick={onNextWeek}
          className='flex h-9 w-9 items-center justify-center rounded-3xl border border-slate-200 bg-white text-slate-500 transition hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          aria-label={t.nextWeek}
        >
          <ChevronRight className='h-4 w-4' />
        </button>
        <button
          type='button'
          onClick={onToday}
          className='flex h-9 items-center gap-1.5 rounded-3xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
        >
          <CalendarDays className='h-3.5 w-3.5' />
          {t.today}
        </button>
        <span className='ml-1 hidden text-sm font-extrabold text-slate-700 sm:block dark:text-slate-200'>
          {rangeLabel}
        </span>
      </div>

      <div className='flex flex-wrap items-center gap-2'>
        <button
          type='button'
          onClick={onCopyDay}
          disabled={!canCopyDay}
          className='flex h-9 items-center gap-1.5 rounded-3xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:border-violet-300 hover:text-violet-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
        >
          <Copy className='h-3.5 w-3.5' />
          {t.copyDay}
        </button>
        <button
          type='button'
          onClick={onConfigure}
          className='flex h-9 items-center gap-1.5 rounded-3xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:border-violet-300 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
        >
          <Settings2 className='h-3.5 w-3.5' />
          {t.configureTimetable}
        </button>
        <button
          type='button'
          onClick={onAddSubject}
          disabled={!canAddSubject}
          className='flex h-9 items-center gap-1.5 rounded-3xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 text-xs font-bold text-white shadow-md shadow-violet-600/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50'
        >
          <Plus className='h-4 w-4' />
          {t.addSubject}
        </button>
      </div>
    </div>
  );
};

export default TimetableToolbar;
