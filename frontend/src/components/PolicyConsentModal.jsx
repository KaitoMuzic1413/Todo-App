import { useEffect, useRef, useState } from 'react';
import useScrollLock from '@/hooks/useScrollLock';
import { useLanguage } from '@/lib/i18n';
import { Check, ShieldCheck, X } from 'lucide-react';
import { getLocalizedPolicies } from '@/pages/LegalPoliciesPage';

const PolicyConsentModal = ({ open, onAccept, onDecline }) => {
  const { language, setLanguage, t } = useLanguage();
  const isVietnamese = language === 'vi';
  const policies = getLocalizedPolicies(language);
  const contentRef = useRef(null);
  const [reachedEnd, setReachedEnd] = useState(false);
  useScrollLock(open);

  useEffect(() => {
    if (!open) return undefined;

    const frame = window.requestAnimationFrame(() => {
      setReachedEnd(false);
      const element = contentRef.current;
      if (element && element.scrollHeight <= element.clientHeight + 8) {
        setReachedEnd(true);
      }
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [open]);

  const handleScroll = () => {
    const element = contentRef.current;
    if (element && element.scrollTop + element.clientHeight >= element.scrollHeight - 12) {
      setReachedEnd(true);
    }
  };

  if (!open) return null;

  return (
    <div className='fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-md sm:p-6' role='presentation'>
      <section role='dialog' aria-modal='true' aria-labelledby='policy-consent-title' className='flex h-[min(82dvh,680px)] max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-violet-300/40 bg-white shadow-accent-ring dark:border-violet-400/20 dark:bg-slate-900 dark:shadow-accent-ring'>
        <header className='flex shrink-0 items-center gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:px-7'>
          <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-3xl bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'><ShieldCheck className='h-5 w-5' /></span>
          <div className='min-w-0 flex-1'>
            <h2 id='policy-consent-title' className='text-lg font-bold text-slate-900 dark:text-white sm:text-xl'>{t.reviewPolicies}</h2>
            <p className='mt-1 text-xs text-slate-500 dark:text-slate-400'>{t.policyScrollToAccept}</p>
          </div>
          <div className='flex shrink-0 items-center rounded-3xl border border-slate-200 p-1 dark:border-slate-700' role='group' aria-label={t.policyLanguage}>
            <button type='button' onClick={() => setLanguage('vi')} aria-pressed={isVietnamese} className={`rounded-3xl px-2.5 py-1.5 text-xs font-semibold transition ${isVietnamese ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200' : 'text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>VI</button>
            <button type='button' onClick={() => setLanguage('en')} aria-pressed={!isVietnamese} className={`rounded-3xl px-2.5 py-1.5 text-xs font-semibold transition ${!isVietnamese ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200' : 'text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>EN</button>
          </div>
          <button type='button' onClick={onDecline} aria-label={t.closeDialog} className='flex h-10 w-10 shrink-0 items-center justify-center rounded-3xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'><X className='h-5 w-5' /></button>
        </header>

        <div data-policy-scroll-area ref={contentRef} onScroll={handleScroll} className='sidebar-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-7'>
          <p className='mb-8 rounded-3xl border border-violet-200 bg-violet-50 p-4 text-sm leading-6 text-violet-950 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-100'>{t.policyConsentNoticePrefix}<strong>{t.policyAcceptAction}</strong>{t.policyConsentNoticeSuffix}</p>
          {Object.entries(policies).map(([slug, policy]) => (
            <section key={slug} className='mb-9 last:mb-0'>
              <p className='text-xs font-bold uppercase tracking-[0.14em] text-violet-600 dark:text-violet-300'>Kaito Todo · {t.updatedLabel} {policy.updated}</p>
              <h3 className='mt-2 text-xl font-bold text-slate-900 dark:text-white'>{policy.title}</h3>
              <p className='mt-3 text-sm leading-7 text-slate-600 dark:text-slate-300'>{policy.intro}</p>
              <div className='mt-5 space-y-5'>
                {policy.sections.map(([heading, body]) => (
                  <div key={heading}>
                    <h4 className='font-semibold text-slate-800 dark:text-slate-100'>{heading}</h4>
                    <p className='mt-2 whitespace-pre-line text-sm leading-7 text-slate-600 dark:text-slate-300'>{body}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}
          <p className='mt-8 border-t border-slate-200 pt-5 text-xs leading-6 text-slate-500 dark:border-slate-800 dark:text-slate-400'>{t.policyDeclineInstructions}</p>
        </div>

        <footer className='flex shrink-0 flex-col-reverse gap-3 border-t border-slate-200 bg-white/95 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/95 sm:flex-row sm:items-center sm:justify-between sm:px-7'>
          <p className='text-xs text-slate-500 dark:text-slate-400'>{reachedEnd ? t.policyReachedEnd : t.policyScrollToContinue}</p>
          <div className='flex gap-3'>
            <button type='button' onClick={onDecline} className='flex-1 rounded-3xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 sm:flex-none'><X className='mr-2 inline h-4 w-4' />{t.policyDeclineAction}</button>
            <button type='button' onClick={onAccept} disabled={!reachedEnd} className='flex-1 rounded-3xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-strong transition disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none sm:flex-none'><Check className='mr-2 inline h-4 w-4' />{t.policyAcceptAction}</button>
          </div>
        </footer>
      </section>
    </div>
  );
};

export default PolicyConsentModal;
