import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import useScrollLock from '@/hooks/useScrollLock';
import { useLanguage } from '@/lib/i18n';
import {
  computeTimetable,
  normalizeTimetableSettings,
  TIMETABLE_LIMITS,
  validateTimetableSettings,
  WEEKDAYS,
} from '@/lib/timetable';

const SessionFields = ({ label, config, onChange, t, language }) => {
  const update = (key, value) => onChange({ ...config, [key]: value });

  return (
    <fieldset className='rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-slate-700 dark:bg-slate-900/40'>
      <legend className='px-1 text-xs font-extrabold uppercase tracking-wide text-violet-700 dark:text-violet-300'>
        {label}
      </legend>
      <div className='mt-3 grid grid-cols-2 gap-3'>
        <label className='space-y-1'>
          <span className='text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
            {t.startTime}
          </span>
          <input
            type='time'
            value={config.startTime || ''}
            onChange={(event) => update('startTime', event.target.value)}
            className='h-9 w-full rounded-2xl border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
          />
        </label>

        <label className='space-y-1'>
          <span className='text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
            {t.periodDuration}
          </span>
          <input
            type='number'
            min={TIMETABLE_LIMITS.minPeriodMinutes}
            max={TIMETABLE_LIMITS.maxPeriodMinutes}
            value={config.periodMinutes || ''}
            onChange={(event) => update('periodMinutes', event.target.value)}
            placeholder={language === 'vi' ? 'VD: 45' : 'e.g. 45'}
            className='h-9 w-full rounded-2xl border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
          />
        </label>

        <label className='space-y-1'>
          <span className='text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
            {t.numberOfPeriods}
          </span>
          <input
            type='number'
            min={0}
            max={TIMETABLE_LIMITS.maxPeriods}
            value={config.periodCount || ''}
            onChange={(event) => update('periodCount', event.target.value)}
            placeholder='0'
            className='h-9 w-full rounded-2xl border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
          />
        </label>

        <label className='space-y-1'>
          <span className='text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
            {t.breakAfterPeriods}
          </span>
          <input
            type='number'
            min={TIMETABLE_LIMITS.minBreakEvery}
            max={TIMETABLE_LIMITS.maxBreakEvery}
            value={config.breakEvery || ''}
            onChange={(event) => update('breakEvery', event.target.value)}
            placeholder='2'
            className='h-9 w-full rounded-2xl border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
          />
        </label>

        <label className='col-span-2 space-y-1'>
          <span className='text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
            {t.breakDuration}
          </span>
          <input
            type='number'
            min={0}
            max={TIMETABLE_LIMITS.maxBreakMinutes}
            value={config.breakMinutes || ''}
            onChange={(event) => update('breakMinutes', event.target.value)}
            placeholder='0'
            className='h-9 w-full rounded-2xl border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
          />
        </label>
      </div>
      <p className='mt-2 text-[11px] text-slate-400'>
        {t.breakAfterPeriodsHint}
      </p>
    </fieldset>
  );
};

const TimetableConfigModal = ({
  open,
  onClose,
  settings,
  isSaving = false,
  errorMessage = '',
  onSave,
}) => {
  const { t, language } = useLanguage();
  const [draft, setDraft] = useState(() => normalizeTimetableSettings(settings));

  useScrollLock(open);

  const validation = useMemo(() => validateTimetableSettings(draft), [draft]);
  const preview = useMemo(() => computeTimetable(draft), [draft]);

  const toggleDay = (value) => {
    setDraft((current) => {
      const has = current.studyDays.includes(value);
      const studyDays = has
        ? current.studyDays.filter((day) => day !== value)
        : [...current.studyDays, value].sort((left, right) => left - right);
      return { ...current, studyDays };
    });
  };

  const handleSave = () => {
    if (!validation.valid) return;
    onSave?.({
      studyDays: draft.studyDays,
      morning: draft.morning,
      afternoon: draft.afternoon,
    });
  };

  return (
    <AnimatePresence>
      {open ? (
        <div
          className='fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm sm:p-6'
          role='presentation'
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2 }}
            onClick={(event) => event.stopPropagation()}
            className='flex max-h-[92vh] w-[min(720px,95vw)] flex-col overflow-hidden rounded-3xl border border-white/80 bg-[linear-gradient(145deg,#ffffff,#f8faff)] shadow-2xl dark:border-white/20 dark:bg-[linear-gradient(145deg,#1b2438,#151e33)]'
          >
            <header className='flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-600'>
              <div>
                <h3 className='text-base font-extrabold text-slate-900 dark:text-white'>{t.configureTimetable}</h3>
                <p className='text-xs text-slate-400'>{t.configureTimetableHint}</p>
              </div>
              <button
                type='button'
                onClick={onClose}
                className='flex h-8 w-8 items-center justify-center rounded-3xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                aria-label={t.close}
              >
                <X className='h-4 w-4' />
              </button>
            </header>

            <div className='min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5'>
              <section className='space-y-2'>
                <h4 className='text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300'>
                  {t.studyDays}
                </h4>
                <div className='flex flex-wrap gap-2'>
                  {WEEKDAYS.map((day) => {
                    const active = draft.studyDays.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type='button'
                        aria-pressed={active}
                        onClick={() => toggleDay(day.value)}
                        className={`flex items-center gap-1.5 rounded-3xl border px-3 py-2 text-xs font-bold transition ${
                          active
                            ? 'border-violet-400 bg-violet-100 text-violet-700 dark:border-violet-500/50 dark:bg-violet-500/20 dark:text-violet-100'
                            : 'border-slate-200 bg-white text-slate-500 hover:border-violet-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                        }`}
                      >
                        {active ? <Check className='h-3.5 w-3.5' /> : null}
                        {language === 'vi' ? day.vi : day.en}
                      </button>
                    );
                  })}
                </div>
                <p className='text-[11px] text-slate-400'>{t.studyDaysHint}</p>
              </section>

              <div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
                <SessionFields
                  sessionKey='morning'
                  label={t.morningSession}
                  config={draft.morning}
                  onChange={(morning) => setDraft((current) => ({ ...current, morning }))}
                  t={t}
                  language={language}
                />
                <SessionFields
                  sessionKey='afternoon'
                  label={t.afternoonSession}
                  config={draft.afternoon}
                  onChange={(afternoon) => setDraft((current) => ({ ...current, afternoon }))}
                  t={t}
                  language={language}
                />
              </div>

              <section className='space-y-2'>
                <h4 className='text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300'>
                  {t.schedulePreview}
                </h4>
                <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
                  {[
                    { key: 'morning', label: t.morningSession, slots: preview.morning },
                    { key: 'afternoon', label: t.afternoonSession, slots: preview.afternoon },
                  ].map(({ key, label, slots }) => (
                    <div key={key} className='rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/40'>
                      <p className='text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                        {label}
                      </p>
                      {slots.length ? (
                        <ul className='mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300'>
                          {slots.map((slot) => (
                            <li key={`${slot.type}-${slot.periodNumber ?? slot.afterPeriod}-${slot.startMinutes}`} className='flex items-center justify-between gap-2'>
                              <span className={slot.type === 'break' ? 'italic text-slate-400' : 'font-semibold'}>
                                {slot.type === 'break'
                                  ? `${t.break} · ${slot.startTime}–${slot.endTime}`
                                  : `${t.period} ${slot.periodNumber}`}
                              </span>
                              <span className='tabular-nums text-slate-500 dark:text-slate-400'>
                                {slot.startTime}–{slot.endTime}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className='mt-2 text-xs text-slate-400'>{t.noPeriodsConfigured}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {!validation.valid ? (
                <ul className='space-y-1 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-200'>
                  {validation.errors.map((error) => <li key={error}>• {error}</li>)}
                </ul>
              ) : null}

              {errorMessage ? (
                <p className='rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-200'>
                  {errorMessage}
                </p>
              ) : null}
            </div>

            <footer className='flex items-center justify-end gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-600'>
              <button
                type='button'
                onClick={onClose}
                className='rounded-3xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              >
                {t.cancel}
              </button>
              <button
                type='button'
                onClick={handleSave}
                disabled={!validation.valid || isSaving}
                className='rounded-3xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-violet-600/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50'
              >
                {isSaving ? t.saving : t.saveConfiguration}
              </button>
            </footer>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
};

export default TimetableConfigModal;
