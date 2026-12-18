import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useBranch } from '../../context/BranchContext';
import { useToast } from '../../context/ToastContext';
import Modal from '../../components/common/Modal';
import Skeleton from '../../components/common/Skeleton';
import { cn, formatDateTime } from '../../utils/format';

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-xl bg-[var(--surface-muted)] px-3 py-2.5 text-center dark:bg-white/[0.04]">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </p>
      <p
        className={cn(
          'mt-0.5 text-base font-semibold tabular-nums',
          tone === 'ok' && 'text-emerald-600 dark:text-emerald-400',
          tone === 'bad' && 'text-rose-600 dark:text-rose-400',
          !tone && 'text-[var(--text-primary)]'
        )}
      >
        {value}
      </p>
    </div>
  );
}

export default function SentAlerts() {
  const { user } = useAuth();
  const { selectedBranch } = useBranch();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const basePath = user?.role === 'TRAINER' ? '/trainer/alerts' : '/owner/alerts';

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { data } = await api.get('/alerts/campaigns');
        setItems(data.items || []);
      } catch (error) {
        toast.push(error.response?.data?.message || 'Could not load sent alerts', 'error');
      } finally {
        setLoading(false);
      }
    };
    load();
    const onRefresh = () => load();
    window.addEventListener('app:refresh', onRefresh);
    return () => window.removeEventListener('app:refresh', onRefresh);
  }, [selectedBranch]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl">
        <Skeleton rows={6} />
      </div>
    );
  }

  const recipients = Array.isArray(selected?.recipients) ? selected.recipients : [];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Sent alerts
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Tap a row to view full details.
          </p>
        </div>
        <Link
          to={`${basePath}/send`}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-400"
        >
          <Plus size={16} />
          New alert
        </Link>
      </div>

      {items.length ? (
        <div
          className={cn(
            'divide-y divide-[var(--surface-border)] rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)]',
            items.length > 4 ? 'max-h-[22rem] overflow-y-auto overscroll-contain' : 'overflow-hidden'
          )}
        >
          {items.map((item) => {
            const sent = item.sentCount || 0;
            const delivered = item.deliveredCount || 0;
            const failed = item.failedCount || 0;
            return (
              <button
                key={item._id || item.id}
                type="button"
                onClick={() => setSelected(item)}
                className="flex w-full items-start gap-2 px-4 py-3.5 text-left transition hover:bg-[var(--surface-hover)] sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </h2>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {item.audienceLabel || item.audienceKey || 'Members'}
                        {' · '}
                        {formatDateTime(item.createdAt)}
                      </p>
                    </div>
                    <p className="shrink-0 text-right text-xs tabular-nums text-[var(--text-muted)]">
                      <span className="font-medium text-[var(--text-primary)]">{delivered}</span>
                      /{sent} ok
                      {failed > 0 ? (
                        <span className="ml-1.5 text-rose-600 dark:text-rose-400">{failed} fail</span>
                      ) : null}
                    </p>
                  </div>
                  {item.messagePreview ? (
                    <p className="mt-1.5 line-clamp-1 text-sm text-[var(--text-muted)]">
                      {item.messagePreview}
                    </p>
                  ) : null}
                </div>
                <ChevronRight
                  size={16}
                  className="mt-1 shrink-0 text-[var(--text-muted)] opacity-60"
                />
              </button>
            );
          })}
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-[var(--text-muted)]">No alerts sent yet</p>
      )}

      <Modal
        open={!!selected}
        title={selected?.title || 'Alert details'}
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Sent" value={selected.sentCount || 0} />
              <Stat label="Delivered" value={selected.deliveredCount || 0} tone="ok" />
              <Stat label="Failed" value={selected.failedCount || 0} tone="bad" />
            </div>

            <div className="space-y-1.5 text-sm">
              <p className="text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-primary)]">Audience:</span>{' '}
                {selected.audienceLabel || selected.audienceKey || '—'}
              </p>
              <p className="text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-primary)]">Sent by:</span>{' '}
                {selected.sentByName || '—'}
              </p>
              <p className="text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-primary)]">When:</span>{' '}
                {formatDateTime(selected.createdAt)}
              </p>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Message
              </p>
              <p className="whitespace-pre-wrap rounded-xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3.5 py-3 text-sm leading-6 text-[var(--text-primary)]">
                {selected.messagePreview || '—'}
              </p>
            </div>

            {recipients.length ? (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Recipients ({recipients.length})
                </p>
                <ul className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-[var(--surface-border)] p-2">
                  {recipients.map((r, index) => (
                    <li
                      key={String(r.memberId || r.phone || r.email || index)}
                      className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate text-[var(--text-primary)]">
                        {r.name || 'Member'}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 text-xs font-medium',
                          r.ok || r.emailSent || r.smsSent || r.whatsappSent
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {r.ok || r.emailSent || r.smsSent || r.whatsappSent ? 'Sent' : 'Failed'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setSelected(null)}
              className="w-full rounded-xl border border-[var(--surface-border)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)]"
            >
              Close
            </button>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
