import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, X } from 'lucide-react';
import SelectMenu from '@/components/ui/select-menu';
import useScrollLock from '@/hooks/useScrollLock';
import { useLanguage } from '@/lib/i18n';
import { WEEKDAYS } from '@/lib/timetable';

const CopyDayModal = ({
  open,
  onClose,
  studyDays = [],
  isSaving = false,
  errorMessage = '',
  onSubmit,
}) => {
  const { t, language } = useLanguage();

  const options = studyDays.map((value) => {
    const day = WEEKDAYS.find((entry) => entry.value === value);
    return { value: String(value), label: language === 'vi' ? day?.vi : day?.en };
  });

  const [fromDay, setFromDay] = useState(() => options[0]?.value ?? '');
  const [toDay, setToDay] = useState(() => options[1]?.value ?? options[0]?.value ?? '');

  useScrollLock(open);

  const canSubmit = fromDay && toDay && fromDay !== toDay && !isSaving;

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
            className='w-[min(440px,94vw)] overflow-hidden rounded-3xl border border-white/80 bg-[linear-gradient(145deg,#ffffff,#f8faff)] shadow-2xl dark:border-white/20 dark:bg-[linear-gradient(145deg,#1b2438,#151e33)]'
          >
            <header className='flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-600'>
              <div>
                <h3 className='text-base font-extrabold text-slate-900 dark:text-white'>{t.copyDayTitle}</h3>
                <p className='text-xs text-slate-400'>{t.copyDayDescription}</p>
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

            <div className='space-y-4 px-6 py-5'>
              <label className='block space-y-1.5'>
                <span className='text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                  {t.copyFromDay}
                </span>
                <SelectMenu
                  ariaLabel={t.copyFromDay}
                  value={fromDay}
                  onChange={setFromDay}
                  options={options}
                  className='h-10 w-full'
                />
              </label>

              <div className='flex justify-center text-slate-300 dark:text-slate-600'>
                <ArrowRight className='h-4 w-4' />
              </div>

              <label className='block space-y-1.5'>
                <span className='text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                  {t.copyToDayLabel}
                </span>
                <SelectMenu
                  ariaLabel={t.copyToDayLabel}
                  value={toDay}
                  onChange={setToDay}
                  options={options}
                  className='h-10 w-full'
                />
              </label>

              {fromDay && toDay && fromDay === toDay ? (
                <p className='text-xs font-semibold text-amber-600 dark:text-amber-300'>{t.copySameDayWarning}</p>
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
                onClick={() => onSubmit?.({ fromDay: Number(fromDay), toDay: Number(toDay) })}
                disabled={!canSubmit}
                className='rounded-3xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-violet-600/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50'
              >
                {isSaving ? t.saving : t.copyDayConfirm}
              </button>
            </footer>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
};

export default CopyDayModal;
