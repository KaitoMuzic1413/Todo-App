import { useMemo } from 'react';
import { CalendarRange, Settings2 } from 'lucide-react';
import SubjectCard from '@/components/timetable/SubjectCard';
import { useLanguage } from '@/lib/i18n';
import { computeTimetable, getSubjectSlotKey, indexSubjectsBySlot, isSameLocalDay } from '@/lib/timetable';

const formatDayDate = (date, locale) => new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit' }).format(date);

const TimetableGrid = ({
  settings,
  subjects = [],
  weekDays = [],
  today = new Date(),
  onAddSubject,
  onEditSubject,
  onOpenConfig,
}) => {
  const { t, language } = useLanguage();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';

  const preview = useMemo(() => computeTimetable(settings), [settings]);
  const subjectIndex = useMemo(() => indexSubjectsBySlot(subjects), [subjects]);

  const activeDays = useMemo(
    () => weekDays.filter((day) => settings?.studyDays?.includes(day.value)),
    [weekDays, settings]
  );

  const slots = useMemo(() => [...preview.morning, ...preview.afternoon], [preview]);

  const hasPeriods = slots.some((slot) => slot.type === 'period');

  if (!hasPeriods || activeDays.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-slate-200 bg-white/60 px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900/40'>
        <span className='flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-200'>
          <CalendarRange className='h-6 w-6' />
        </span>
        <h3 className='text-base font-extrabold text-slate-900 dark:text-white'>{t.emptyTimetableTitle}</h3>
        <p className='max-w-sm text-sm text-slate-500 dark:text-slate-400'>{t.emptyTimetableDescription}</p>
        <button
          type='button'
          onClick={onOpenConfig}
          className='mt-1 flex items-center gap-1.5 rounded-3xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-violet-600/25 transition hover:from-violet-700 hover:to-indigo-700'
        >
          <Settings2 className='h-4 w-4' />
          {t.configureTimetable}
        </button>
      </div>
    );
  }

  return (
    <div className='overflow-x-auto rounded-3xl border border-slate-200/80 bg-white/70 shadow-sm dark:border-slate-700 dark:bg-slate-900/40'>
      <table className='w-full min-w-[720px] border-separate border-spacing-0'>
        <thead>
          <tr>
            <th className='sticky left-0 z-10 w-28 border-b border-slate-200/80 bg-white/95 px-3 py-3 text-left text-[11px] font-extrabold uppercase tracking-wide text-slate-400 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95'>
              {t.period}
            </th>
            {activeDays.map((day) => {
              const isToday = isSameLocalDay(day.date, today);
              return (
                <th
                  key={day.value}
                  className={`border-b border-slate-200/80 px-2 py-3 text-center dark:border-slate-700 ${
                    isToday ? 'bg-violet-50/80 dark:bg-violet-500/10' : ''
                  }`}
                >
                  <div className={`text-xs font-extrabold ${isToday ? 'text-violet-700 dark:text-violet-200' : 'text-slate-700 dark:text-slate-200'}`}>
                    {language === 'vi' ? day.vi : day.en}
                  </div>
                  <div className={`text-[10px] font-medium ${isToday ? 'text-violet-500' : 'text-slate-400'}`}>
                    {formatDayDate(day.date, locale)}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {slots.map((slot) => {
            if (slot.type === 'break') {
              return (
                <tr key={`break-${slot.session}-${slot.afterPeriod}-${slot.startMinutes}`}>
                  <td className='sticky left-0 z-10 border-b border-slate-100 bg-white/95 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-300 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-600'>
                    {t.break}
                  </td>
                  <td colSpan={activeDays.length} className='border-b border-slate-100 px-2 py-1.5 dark:border-slate-800'>
                    <div className='h-4 rounded-full bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(148,163,184,0.18)_6px,rgba(148,163,184,0.18)_12px)]' />
                  </td>
                </tr>
              );
            }

            const isAfternoon = slot.session === 'afternoon';
            return (
              <tr key={`period-${slot.session}-${slot.periodNumber}`}>
                <td className='sticky left-0 z-10 border-b border-slate-100 bg-white/95 px-3 py-2 align-middle backdrop-blur dark:border-slate-800 dark:bg-slate-900/95'>
                  <div className='text-[10px] font-bold uppercase tracking-wide text-violet-500 dark:text-violet-300'>
                    {isAfternoon ? (t.afternoon || 'PM') : (t.morning || 'AM')}
                  </div>
                  <div className='text-xs font-extrabold text-slate-700 dark:text-slate-200'>{t.period} {slot.periodNumber}</div>
                  <div className='text-[10px] tabular-nums text-slate-400'>{slot.startTime}–{slot.endTime}</div>
                </td>
                {activeDays.map((day) => {
                  const subject = subjectIndex.get(getSubjectSlotKey({
                    dayOfWeek: day.value,
                    session: slot.session,
                    periodNumber: slot.periodNumber,
                  }));
                  const isToday = isSameLocalDay(day.date, today);
                  return (
                    <td
                      key={day.value}
                      className={`border-b border-slate-100 p-1.5 align-top dark:border-slate-800 ${
                        isToday ? 'bg-violet-50/40 dark:bg-violet-500/5' : ''
                      }`}
                    >
                      <SubjectCard
                        subject={subject}
                        t={t}
                        onEdit={onEditSubject}
                        onAdd={() => onAddSubject?.(day.value, slot.session, slot.periodNumber)}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default TimetableGrid;
