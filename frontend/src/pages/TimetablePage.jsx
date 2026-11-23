import { useCallback, useMemo, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { toast } from 'sonner';
import { LayoutShell } from '@/components/LayoutShell';
import Header from '@/components/Header';
import TimetableToolbar from '@/components/timetable/TimetableToolbar';
import TimetableGrid from '@/components/timetable/TimetableGrid';
import SubjectModal from '@/components/timetable/SubjectModal';
import TimetableConfigModal from '@/components/timetable/TimetableConfigModal';
import CopyDayModal from '@/components/timetable/CopyDayModal';
import useTimetable from '@/hooks/useTimetable';
import { useLanguage } from '@/lib/i18n';
import {
  computeTimetable,
  getSubjectSlotKey,
  getWeekDays,
  getWeekStart,
  WEEKDAYS,
} from '@/lib/timetable';

const getStoredUser = () => {
  try {
    const stored = localStorage.getItem('todo-user');
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
};

const dayName = (value, language) => {
  const day = WEEKDAYS.find((entry) => entry.value === value);
  return language === 'vi' ? day?.vi : day?.en;
};

const TimetablePage = () => {
  const { t, language } = useLanguage();
  const [currentUser] = useState(getStoredUser);
  const {
    timetable,
    isLoading,
    isError,
    refetch,
    saveSettings,
    isSavingSettings,
    createSubject,
    isCreatingSubject,
    updateSubject,
    isUpdatingSubject,
    deleteSubject,
    isDeletingSubject,
    copyDay,
    isCopyingDay,
  } = useTimetable(currentUser?._id);

  const { settings, subjects, version } = timetable;

  const [weekStart, setWeekStart] = useState(() => getWeekStart(new Date()));
  const [configOpen, setConfigOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [subjectModal, setSubjectModal] = useState(null);
  const [modalError, setModalError] = useState('');

  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const preview = useMemo(() => computeTimetable(settings), [settings]);

  const slotInfoByKey = useMemo(() => {
    const map = new Map();
    for (const slot of [...preview.morning, ...preview.afternoon]) {
      if (slot.type !== 'period') continue;
      map.set(`${slot.session}:${slot.periodNumber}`, slot);
    }
    return map;
  }, [preview]);

  const firstEmptySlot = (() => {
    const taken = new Set(subjects.map((subject) => getSubjectSlotKey(subject)));
    const days = settings.studyDays.length ? settings.studyDays : WEEKDAYS.map((day) => day.value);
    for (const day of days) {
      for (const slot of [...preview.morning, ...preview.afternoon]) {
        if (slot.type !== 'period') continue;
        const key = `${day}:${slot.session}:${slot.periodNumber}`;
        if (!taken.has(key)) {
          return { dayOfWeek: day, session: slot.session, periodNumber: slot.periodNumber };
        }
      }
    }
    return null;
  })();

  const hasSlots = preview.morning.some((slot) => slot.type === 'period')
    || preview.afternoon.some((slot) => slot.type === 'period');

  const errorMessage = (error, fallback) => error?.response?.data?.message || fallback;

  const openSubjectModal = useCallback((initial) => {
    setModalError('');
    setSubjectModal(initial);
  }, []);

  const handleAddSubject = useCallback(() => {
    if (!hasSlots || !firstEmptySlot) {
      if (!hasSlots) {
        setConfigOpen(true);
        return;
      }
      toast.info(t.timetableFull || t.noEmptySlot);
      return;
    }
    openSubjectModal({
      mode: 'create',
      initial: firstEmptySlot,
      slotInfo: firstEmptySlot,
    });
  }, [hasSlots, firstEmptySlot, openSubjectModal, t]);

  const handleAddToSlot = useCallback((dayOfWeek, session, periodNumber) => {
    openSubjectModal({ mode: 'create', initial: { dayOfWeek, session, periodNumber } });
  }, [openSubjectModal]);

  const handleEditSubject = useCallback((subject) => {
    openSubjectModal({ mode: 'edit', initial: subject });
  }, [openSubjectModal]);

  const handleSaveSubject = async (payload) => {
    if (!subjectModal) return;
    try {
      if (subjectModal.mode === 'edit') {
        await updateSubject({ subjectId: subjectModal.initial._id, payload });
        toast.success(t.subjectUpdated);
      } else {
        await createSubject({ ...subjectModal.initial, ...payload });
        toast.success(t.subjectCreated);
      }
      setSubjectModal(null);
      setModalError('');
    } catch (error) {
      setModalError(errorMessage(error, t.subjectSaveError));
    }
  };

  const handleDeleteSubject = async () => {
    if (!subjectModal?.initial?._id) return;
    try {
      await deleteSubject(subjectModal.initial._id);
      toast.success(t.subjectDeleted);
      setSubjectModal(null);
      setModalError('');
    } catch (error) {
      setModalError(errorMessage(error, t.subjectDeleteError));
    }
  };

  const handleCopySubjectToDay = async (toDay) => {
    if (!subjectModal?.initial?._id) return;
    const subject = subjectModal.initial;
    try {
      await createSubject({
        dayOfWeek: toDay,
        session: subject.session,
        periodNumber: subject.periodNumber,
        name: subject.name,
        room: subject.room,
        teacher: subject.teacher,
        color: subject.color,
      });
      toast.success(t.subjectCopied);
      setSubjectModal(null);
      setModalError('');
    } catch (error) {
      setModalError(errorMessage(error, t.subjectCopyError));
    }
  };

  const handleSaveSettings = async (nextSettings) => {
    try {
      await saveSettings({ settings: nextSettings, version });
      toast.success(t.configSaved);
      setConfigOpen(false);
      setModalError('');
    } catch (error) {
      if (error?.response?.status === 409) {
        refetch();
      }
      setModalError(errorMessage(error, t.configSaveError));
    }
  };

  const handleCopyDay = async ({ fromDay, toDay }) => {
    try {
      const result = await copyDay({ fromDay, toDay });
      toast.success(
        (t.copyDaySuccess || '').replace('{count}', String(result?.copied ?? 0))
      );
      setCopyOpen(false);
      setModalError('');
    } catch (error) {
      setModalError(errorMessage(error, t.copyDayError));
    }
  };

  const subjectSlotInfo = subjectModal?.mode === 'edit'
    ? (() => {
        const slot = slotInfoByKey.get(`${subjectModal.initial.session}:${subjectModal.initial.periodNumber}`);
        return {
          dayName: dayName(subjectModal.initial.dayOfWeek, language),
          session: subjectModal.initial.session,
          periodNumber: subjectModal.initial.periodNumber,
          startTime: slot?.startTime,
          endTime: slot?.endTime,
        };
      })()
    : subjectModal
      ? {
          dayName: dayName(subjectModal.initial.dayOfWeek, language),
          session: subjectModal.initial.session,
          periodNumber: subjectModal.initial.periodNumber,
          startTime: slotInfoByKey.get(`${subjectModal.initial.session}:${subjectModal.initial.periodNumber}`)?.startTime,
          endTime: slotInfoByKey.get(`${subjectModal.initial.session}:${subjectModal.initial.periodNumber}`)?.endTime,
        }
      : null;

  const copyDayOptions = subjectModal?.mode === 'edit'
    ? settings.studyDays
        .filter((day) => day !== subjectModal.initial.dayOfWeek)
        .map((day) => ({ value: String(day), label: dayName(day, language) }))
    : [];

  const canCopyDay = settings.studyDays.length > 1 && subjects.length > 0;

  if (!currentUser?._id) return null;

  return (
    <LayoutShell>
      <div className='space-y-5 pb-12'>
        <Header />

        <div className='flex items-center gap-3'>
          <span className='flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-md shadow-violet-500/25'>
            <CalendarRange className='h-5 w-5' />
          </span>
          <div>
            <h1 className='text-xl font-extrabold tracking-tight text-slate-900 dark:text-white'>{t.timetableTitle}</h1>
            <p className='text-xs text-slate-500 dark:text-slate-400'>{t.timetableSubtitle}</p>
          </div>
        </div>

        <TimetableToolbar
          weekStart={weekStart}
          onPrevWeek={() => setWeekStart((current) => { const next = new Date(current); next.setDate(next.getDate() - 7); return next; })}
          onNextWeek={() => setWeekStart((current) => { const next = new Date(current); next.setDate(next.getDate() + 7); return next; })}
          onToday={() => setWeekStart(getWeekStart(new Date()))}
          onConfigure={() => { setModalError(''); setConfigOpen(true); }}
          onAddSubject={handleAddSubject}
          onCopyDay={() => { setModalError(''); setCopyOpen(true); }}
          canAddSubject={hasSlots}
          canCopyDay={canCopyDay}
        />

        <p className='rounded-2xl border border-violet-100 bg-violet-50/60 px-4 py-2.5 text-xs font-medium text-violet-700 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-200'>
          {t.timetableRecurringNotice}
        </p>

        {isLoading ? (
          <div className='grid h-96 place-items-center rounded-3xl border border-slate-200 bg-white/70 backdrop-blur-sm dark:border-slate-600 dark:bg-slate-800/50'>
            <div className='flex flex-col items-center gap-3 text-violet-600 dark:text-violet-400'>
              <CalendarRange className='h-8 w-8 animate-bounce' />
              <p className='text-xs font-bold uppercase tracking-wider text-slate-500'>{t.loading}</p>
            </div>
          </div>
        ) : isError ? (
          <section className='rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700 dark:border-rose-700 dark:bg-rose-900/40 dark:text-rose-200'>
            <p>{t.timetableLoadError}</p>
            <button type='button' onClick={() => refetch()} className='mt-3 font-semibold underline'>
              {t.retry}
            </button>
          </section>
        ) : (
          <TimetableGrid
            settings={settings}
            subjects={subjects}
            weekDays={weekDays}
            onAddSubject={handleAddToSlot}
            onEditSubject={handleEditSubject}
            onOpenConfig={() => { setModalError(''); setConfigOpen(true); }}
          />
        )}
      </div>

      <TimetableConfigModal
        key={configOpen ? `config-${version}` : 'config-closed'}
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        settings={settings}
        isSaving={isSavingSettings}
        errorMessage={modalError}
        onSave={handleSaveSettings}
      />

      <SubjectModal
        key={subjectModal
          ? (subjectModal.initial?._id
            ?? `${subjectModal.initial.dayOfWeek}-${subjectModal.initial.session}-${subjectModal.initial.periodNumber}`)
          : 'subject-closed'}
        open={Boolean(subjectModal)}
        onClose={() => { setSubjectModal(null); setModalError(''); }}
        initial={subjectModal?.initial}
        slotInfo={subjectSlotInfo}
        isSaving={isCreatingSubject || isUpdatingSubject || isDeletingSubject}
        errorMessage={modalError}
        onSave={handleSaveSubject}
        onDelete={handleDeleteSubject}
        onCopyToDay={handleCopySubjectToDay}
        copyDayOptions={copyDayOptions}
      />

      <CopyDayModal
        key={copyOpen ? 'copy-open' : 'copy-closed'}
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        studyDays={settings.studyDays}
        isSaving={isCopyingDay}
        errorMessage={modalError}
        onSubmit={handleCopyDay}
      />
    </LayoutShell>
  );
};

export default TimetablePage;
