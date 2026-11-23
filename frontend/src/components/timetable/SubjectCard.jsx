import { motion } from 'framer-motion';
import { MapPin, Plus, User } from 'lucide-react';
import { SUBJECT_COLOR_STYLES } from '@/lib/timetable';

const SubjectCard = ({ subject, onEdit, onAdd, t }) => {
  if (!subject) {
    return (
      <button
        type='button'
        onClick={onAdd}
        className='group flex h-full min-h-[64px] w-full items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/40 text-slate-300 transition hover:border-violet-300 hover:bg-violet-50/60 hover:text-violet-500 dark:border-slate-700 dark:bg-slate-900/30 dark:text-slate-600 dark:hover:border-violet-500/50 dark:hover:bg-violet-500/10'
        aria-label={t.addSubject}
      >
        <Plus className='h-4 w-4 transition group-hover:scale-110' />
      </button>
    );
  }

  const styles = SUBJECT_COLOR_STYLES[subject.color] || SUBJECT_COLOR_STYLES.violet;

  return (
    <motion.button
      type='button'
      layout
      onClick={() => onEdit?.(subject)}
      className={`flex h-full min-h-[64px] w-full flex-col gap-1 rounded-2xl border p-2.5 text-left transition hover:shadow-md ${styles.chip}`}
    >
      <span className='line-clamp-2 text-xs font-extrabold leading-tight'>{subject.name}</span>
      {subject.room ? (
        <span className='flex items-center gap-1 text-[10px] font-medium opacity-80'>
          <MapPin className='h-3 w-3 shrink-0' />
          <span className='truncate'>{subject.room}</span>
        </span>
      ) : null}
      {subject.teacher ? (
        <span className='flex items-center gap-1 text-[10px] font-medium opacity-80'>
          <User className='h-3 w-3 shrink-0' />
          <span className='truncate'>{subject.teacher}</span>
        </span>
      ) : null}
    </motion.button>
  );
};

export default SubjectCard;
