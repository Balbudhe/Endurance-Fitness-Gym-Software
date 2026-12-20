import { useEffect, useMemo, useState } from 'react';
import api from '../../services/api';
import { useBranch } from '../../context/BranchContext';
import PageHeader from '../../components/common/PageHeader';
import Skeleton from '../../components/common/Skeleton';
import DataTable from '../../components/tables/DataTable';
import Badge from '../../components/common/Badge';
import MobileCard, { MobileCardHeader, MobileCardMeta } from '../../components/mobile/MobileCard';
import { parseIsoDateLocal } from '../../utils/dates';

const formatBirthdayDate = (value) => {
  const date = parseIsoDateLocal(value);
  if (!date) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const wishBadge = (sent) =>
  sent ? <Badge tone="green">Sent</Badge> : <Badge tone="amber">Not sent</Badge>;

const whenBadge = (when) =>
  when === 'today' ? <Badge tone="blue">Today</Badge> : <Badge tone="slate">Upcoming</Badge>;

const daysLabel = (days) => {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
};

export default function Birthdays() {
  const { selectedBranch } = useBranch();
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({ today: 0, upcoming: 0, sent: 0 });
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState('all');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get('/members/birthdays', { params: { days: 30, scope } });
        setRows(data.items || []);
        setCounts(data.counts || { today: 0, upcoming: 0, sent: 0 });
      } catch (err) {
        setRows([]);
        setError(err.response?.data?.message || 'Could not load birthdays');
      } finally {
        setLoading(false);
      }
    };
    load();
    const onRefresh = () => load();
    window.addEventListener('app:refresh', onRefresh);
    return () => window.removeEventListener('app:refresh', onRefresh);
  }, [selectedBranch, scope]);

  const subtitle = useMemo(
    () => 'Today and the next 30 days. Birthday wishes are sent automatically by email.',
    []
  );

  return (
    <div>
      <PageHeader title="Birthdays" subtitle={subtitle} />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Today</p>
          <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{counts.today}</p>
        </div>
        <div className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Upcoming</p>
          <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{counts.upcoming}</p>
        </div>
        <div className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Wish sent</p>
          <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{counts.sent}</p>
        </div>
      </div>

      <div className="mb-4 max-w-xs">
        <label className="block text-xs font-medium text-[var(--text-muted)]">
          Show
          <select
            className="mt-1.5 w-full"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="all">Today and upcoming</option>
            <option value="today">Today</option>
            <option value="upcoming">Upcoming</option>
          </select>
        </label>
      </div>

      {error ? (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      {loading ? (
        <Skeleton />
      ) : (
        <DataTable
          rows={rows}
          empty="No birthdays today or in the next 30 days"
          mobileRender={(r) => (
            <MobileCard>
              <MobileCardHeader
                title={r.name}
                subtitle={`${r.memberCode || '—'} · ${r.phone || 'No phone'}`}
                meta={whenBadge(r.birthdayWhen)}
              />
              <MobileCardMeta
                items={[
                  { label: 'Date', value: formatBirthdayDate(r.nextBirthday) },
                  { label: 'When', value: daysLabel(r.daysUntilBirthday) },
                  { label: 'Message', value: r.wishSent ? 'Sent' : 'Not sent' },
                  { label: 'Branch', value: r.branchId?.name },
                ]}
              />
            </MobileCard>
          )}
          columns={[
            {
              key: 'name',
              header: 'Member',
              render: (r) => (
                <div>
                  <p className="font-medium text-[var(--text-primary)]">{r.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{r.memberCode || '—'}</p>
                </div>
              ),
            },
            { key: 'phone', header: 'Phone' },
            { key: 'branch', header: 'Branch', render: (r) => r.branchId?.name || '—' },
            {
              key: 'birthday',
              header: 'Date',
              render: (r) => (
                <div>
                  <p>{formatBirthdayDate(r.nextBirthday)}</p>
                  <p className="text-xs text-[var(--text-muted)]">{daysLabel(r.daysUntilBirthday)}</p>
                </div>
              ),
            },
            { key: 'when', header: 'When', render: (r) => whenBadge(r.birthdayWhen) },
            { key: 'wish', header: 'Message', render: (r) => wishBadge(r.wishSent) },
          ]}
        />
      )}
    </div>
  );
}
