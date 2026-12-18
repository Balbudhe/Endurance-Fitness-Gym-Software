import { useState } from 'react';
import { Check, ExternalLink, MessageCircle, SkipForward } from 'lucide-react';
import { cn } from '../../utils/format';

export default function WhatsAppQueue({
  items = [],
  autoSentCount = 0,
  onDone,
}) {
  const [index, setIndex] = useState(0);
  const [openedIds, setOpenedIds] = useState(() => new Set());

  if (!items.length) return null;

  const current = items[Math.min(index, items.length - 1)];
  const openedCount = openedIds.size;
  const remaining = items.length - openedCount;
  const done = openedCount >= items.length;

  const markOpened = (id) => {
    setOpenedIds((prev) => {
      const next = new Set(prev);
      next.add(String(id));
      return next;
    });
  };

  const whatsappHref = (item) => {
    const digits = String(item?.phone || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const text = String(item?.message || '')
      .normalize('NFC')
      .replace(/\uFFFD/g, '')
      .trim();
    if (!phone) return item?.whatsappUrl || '';
    const params = new URLSearchParams();
    params.set('phone', phone);
    if (text) params.set('text', text);
    return `https://api.whatsapp.com/send?${params.toString()}`;
  };

  const openCurrent = () => {
    const href = whatsappHref(current);
    if (!href) return;
    window.open(href, '_blank', 'noopener,noreferrer');
    markOpened(current.memberId);
  };

  const openAndNext = () => {
    openCurrent();
    if (index < items.length - 1) setIndex((value) => value + 1);
  };

  const skip = () => {
    if (index < items.length - 1) setIndex((value) => value + 1);
    else onDone?.();
  };

  return (
    <section className="rounded-2xl border border-emerald-200/80 bg-gradient-to-b from-emerald-50/90 to-white p-5 shadow-sm dark:border-emerald-500/20 dark:from-emerald-500/10 dark:to-[var(--surface-card)]">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
          <MessageCircle size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-[var(--text-primary)]">
            WhatsApp follow-up
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-[var(--text-muted)]">
            Emails are sent. WhatsApp cannot auto-send from the browser, so each chat opens with the
            message already typed — tap <strong>Send</strong> in WhatsApp.
            {autoSentCount > 0 ? ` ${autoSentCount} sent automatically via WhatsApp API.` : ''}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3 text-xs font-medium text-slate-600 dark:text-[var(--text-muted)]">
        <span className="rounded-lg bg-white/80 px-2.5 py-1 ring-1 ring-emerald-200/80 dark:bg-black/20 dark:ring-emerald-500/20">
          {items.length} with phone
        </span>
        <span className="rounded-lg bg-white/80 px-2.5 py-1 ring-1 ring-emerald-200/80 dark:bg-black/20 dark:ring-emerald-500/20">
          {openedCount} opened
        </span>
        <span className="rounded-lg bg-white/80 px-2.5 py-1 ring-1 ring-emerald-200/80 dark:bg-black/20 dark:ring-emerald-500/20">
          {remaining} left
        </span>
      </div>

      {!done ? (
        <div className="mt-4 rounded-2xl border border-emerald-100 bg-white p-4 dark:border-emerald-500/15 dark:bg-[var(--surface-elevated)]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Member {index + 1} of {items.length}
          </p>
          <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-[var(--text-primary)]">
            {current.name}
          </p>
          <p className="mt-0.5 text-sm text-slate-500">{current.phone}</p>
          <div className="mt-3 max-h-36 overflow-y-auto rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700 dark:bg-black/20 dark:text-[var(--text-muted)]">
            <p className="whitespace-pre-wrap">{current.message}</p>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={openAndNext}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
            >
              <ExternalLink size={16} />
              Open WhatsApp
            </button>
            <button
              type="button"
              onClick={skip}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[var(--surface-border)] dark:bg-[var(--surface-elevated)] dark:text-[var(--text-primary)]"
            >
              <SkipForward size={16} />
              Skip
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-[var(--text-muted)]">
            WhatsApp opens with this message filled in. Confirm and press Send there, then continue to
            the next member.
          </p>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-white px-4 py-6 text-center dark:border-emerald-500/20 dark:bg-[var(--surface-elevated)]">
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Check size={18} />
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-[var(--text-primary)]">
            WhatsApp queue finished
          </p>
          <p className="mt-1 text-xs text-slate-500">You can review this campaign in Sent alerts.</p>
        </div>
      )}

      <ul className="mt-4 max-h-40 space-y-1.5 overflow-y-auto">
        {items.map((item, itemIndex) => {
          const id = String(item.memberId);
          const opened = openedIds.has(id);
          const active = itemIndex === index && !done;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => setIndex(itemIndex)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition',
                  active
                    ? 'bg-emerald-600/10 font-medium text-emerald-900 dark:text-emerald-200'
                    : opened
                      ? 'text-slate-400 line-through'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-[var(--text-muted)] dark:hover:bg-white/5'
                )}
              >
                <span className="truncate">{item.name}</span>
                {opened ? <Check size={14} className="shrink-0 text-emerald-600" /> : null}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={onDone}
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          {done ? 'Go to sent alerts' : 'Finish later'}
        </button>
      </div>
    </section>
  );
}
