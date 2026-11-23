import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, Trash2, X } from 'lucide-react';
import SelectMenu from '@/components/ui/select-menu';
import useScrollLock from '@/hooks/useScrollLock';
import { useLanguage } from '@/lib/i18n';
import { SUBJECT_COLORS, SUBJECT_COLOR_STYLES } from '@/lib/timetable';

const getInitialForm = (initial) => ({
  name: initial?.name || '',
  room: initial?.room || '',
  teacher: initial?.teacher || '',
  color: initial?.color && SUBJECT_COLORS.includes(initial.color) ? initial.color : SUBJECT_COLORS[0],
});

const SubjectModal = ({
  open,
  onClose,
  initial,
  slotInfo,
  isSaving = false,
  errorMessage = '',
  onSave,
  onDelete,
  onCopyToDay,
  copyDayOptions = [],
}) => {
  const { t, language } = useLanguage();
  const [form, setForm] = useState(() => getInitialForm(initial));
  const [copyTarget, setCopyTarget] = useState('');

  useScrollLock(open);

  const isEditing = Boolean(initial?._id);
  const canSave = form.name.trim().length > 0 && !isSaving;

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!canSave) return;
    onSave?.({
      name: form.name.trim(),
      room: form.room.trim(),
      teacher: form.teacher.trim(),
      color: form.color,
    });
  };

  const sessionLabel = slotInfo?.session === 'afternoon'
    ? (t.afternoon || 'Afternoon')
    : (t.morning || 'Morning');

  return (
    <AnimatePresence>
      {open ? (
        <div
          className='fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm sm:p-6'
          role='presentation'
          onClick={onClose}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2 }}
            onClick={(event) => event.stopPropagation()}
            onSubmit={handleSubmit}
            className='flex max-h-[90vh] w-[min(520px,94vw)] flex-col overflow-hidden rounded-3xl border border-white/80 bg-[linear-gradient(145deg,#ffffff,#f8faff)] shadow-2xl dark:border-white/20 dark:bg-[linear-gradient(145deg,#1b2438,#151e33)]'
          >
            <header className='flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-600'>
              <div className='min-w-0'>
                <h3 className='truncate text-base font-extrabold text-slate-900 dark:text-white'>
                  {isEditing ? t.editSubject : t.addSubject}
                </h3>
                {slotInfo ? (
                  <p className='truncate text-xs text-slate-400'>
                    {slotInfo.dayName} · {sessionLabel} · {t.period} {slotInfo.periodNumber}
                    {slotInfo.startTime ? ` · ${slotInfo.startTime}–${slotInfo.endTime}` : ''}
                  </p>
                ) : null}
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

            <div className='min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5'>
              <label className='block space-y-1.5'>
                <span className='text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                  {t.subjectName}
                </span>
                <input
                  autoFocus
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  maxLength={120}
                  className='h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
                  placeholder={language === 'vi' ? 'VD: Toán' : 'e.g. Mathematics'}
                />
              </label>

              <div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
                <label className='block space-y-1.5'>
                  <span className='text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                    {t.roomNumber}
                  </span>
                  <input
                    value={form.room}
                    onChange={(event) => setForm((current) => ({ ...current, room: event.target.value }))}
                    maxLength={60}
                    className='h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
                    placeholder='A-101'
                  />
                </label>

                <label className='block space-y-1.5'>
                  <span className='text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                    {t.teacherOptional}
                  </span>
                  <input
                    value={form.teacher}
                    onChange={(event) => setForm((current) => ({ ...current, teacher: event.target.value }))}
                    maxLength={120}
                    className='h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-violet-900/30'
                    placeholder={language === 'vi' ? 'Không bắt buộc' : 'Optional'}
                  />
                </label>
              </div>

              <div className='space-y-1.5'>
                <span className='text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                  {t.subjectColor}
                </span>
                <div className='flex flex-wrap gap-2'>
                  {SUBJECT_COLORS.map((color) => (
                    <button
                      key={color}
                      type='button'
                      aria-label={color}
                      aria-pressed={form.color === color}
                      onClick={() => setForm((current) => ({ ...current, color }))}
                      className={`h-8 w-8 rounded-full border-2 transition ${SUBJECT_COLOR_STYLES[color].dot} ${
                        form.color === color
                          ? 'scale-110 border-slate-900 dark:border-white'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {isEditing && copyDayOptions.length ? (
                <div className='space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/40'>
                  <span className='text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'>
                    {t.copyToDay}
                  </span>
                  <div className='flex items-center gap-2'>
                    <SelectMenu
                      ariaLabel={t.copyToDay}
                      value={copyTarget}
                      onChange={setCopyTarget}
                      options={copyDayOptions}
                      placeholder={language === 'vi' ? 'Chọn ngày' : 'Choose a day'}
                      className='h-9 flex-1'
                    />
                    <button
                      type='button'
                      disabled={!copyTarget}
                      onClick={() => onCopyToDay?.(Number(copyTarget))}
                      className='flex h-9 items-center gap-1.5 rounded-3xl border border-violet-300 bg-white px-3 text-xs font-bold text-violet-700 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-violet-500/40 dark:bg-slate-900 dark:text-violet-200'
                    >
                      <Copy className='h-3.5 w-3.5' />
                      {t.copy}
                    </button>
                  </div>
                </div>
              ) : null}

              {errorMessage ? (
                <p className='rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-200'>
                  {errorMessage}
                </p>
              ) : null}
            </div>

            <footer className='flex items-center justify-between gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-600'>
              {isEditing ? (
                <button
                  type='button'
                  onClick={onDelete}
                  className='flex items-center gap-1.5 rounded-3xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-200'
                >
                  <Trash2 className='h-3.5 w-3.5' />
                  {t.delete}
                </button>
              ) : <span />}

              <div className='flex items-center gap-2'>
                <button
                  type='button'
                  onClick={onClose}
                  className='rounded-3xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                >
                  {t.cancel}
                </button>
                <button
                  type='submit'
                  disabled={!canSave}
                  className='rounded-3xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-violet-600/25 transition hover:from-violet-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50'
                >
                  {isSaving ? t.saving : t.save}
                </button>
              </div>
            </footer>
          </motion.form>
        </div>
      ) : null}
    </AnimatePresence>
  );
};

export default SubjectModal;
