import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  Clock,
  MapPin,
  IndianRupee,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useBranch } from '../../context/BranchContext';
import Skeleton from '../../components/common/Skeleton';
import DataTable from '../../components/tables/DataTable';
import { cn, formatDate, formatDateTime, formatMoney, initials } from '../../utils/format';
import { statusBadge } from '../../components/common/Badge';
import AttendanceLocation from '../../components/attendance/AttendanceLocation';
import PaymentHistorySection from './PaymentHistorySection';

const greeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false,
    }).format(new Date())
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const todayLabel = () =>
  new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  });

const daysLeftLabel = (days) => {
  if (days == null) return '?';
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `${days} days`;
};

function KpiCard({ label, value, hint, icon: Icon, to, accent = 'teal' }) {
  const accents = {
    teal: 'bg-brand-500/15 text-brand-600 dark:text-brand-400',
    champagne: 'bg-champagne/15 text-champagne',
    success: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    warn: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  };
  const body = (
    <div className="group h-full rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-sm transition hover:border-brand-400/30 hover:bg-[var(--surface-elevated)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
          {label}
        </p>
        <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', accents[accent])}>
          <Icon size={16} />
        </span>
      </div>
      <p className="mt-3 break-words text-2xl font-semibold leading-8 tracking-tight text-[var(--text-primary)] sm:text-3xl sm:leading-9">{value ?? 0}</p>
      {hint ? <p className="mt-1 break-words text-xs leading-5 text-[var(--text-muted)]">{hint}</p> : null}
      {to ? (
        <p className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand-600 opacity-100 dark:text-brand-400 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
          View <ArrowUpRight size={12} />
        </p>
      ) : null}
    </div>
  );
  return to ? <Link to={to} className="block h-full">{body}</Link> : body;
}

function Panel({ title, subtitle, action, children, padded = true }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--surface-border)] px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-[var(--text-muted)]">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

function ListEmpty({ message }) {
  return <p className="px-1 py-6 text-center text-sm text-[var(--text-muted)]">{message}</p>;
}

export default function OwnerDashboard() {
  const { user } = useAuth();
  const { selectedBranch, currentBranch, branches } = useBranch();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.get('/reports/dashboard');
        if (!cancelled) setData(res.data);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    const onRefresh = () => load({ silent: true });
    window.addEventListener('app:refresh', onRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener('app:refresh', onRefresh);
    };
  }, [selectedBranch]);

  if (loading || !data) {
    return (
      <div className="mx-auto max-w-6xl">
        <Skeleton rows={10} />
      </div>
    );
  }

  const stats = data.stats || {};
  const collectedToday = data.collectedToday || { cash: 0, online: 0, total: 0 };
  const endingSoonMembers = data.endingSoonMembers || [];
  const recentPayments = data.recentPayments || [];
  const recentAdmissions = data.recentAdmissions || [];
  const recentAttendance = data.recentAttendance || [];
  const firstName = (user?.name || 'there').split(' ')[0];
  const branchLabel =
    branches.length === 0
      ? 'No branch yet'
      : selectedBranch === 'ALL'
        ? 'All branches'
        : currentBranch?.name || 'Selected branch';

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Gym / Dashboard
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {greeting()}
            <span className="text-[var(--text-muted)]">, {firstName}</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {todayLabel()} ? {branchLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/owner/alerts/send"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:border-brand-400/40 hover:text-brand-600 dark:hover:text-brand-300"
          >
            <Bell size={16} />
            Send alert
          </Link>
          <Link
            to="/owner/admissions/new"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-600"
          >
            <UserPlus size={16} />
            New admission
          </Link>
        </div>
      </div>

      {branches.length === 0 ? (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-brand-500/30 dark:bg-brand-500/10">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-[var(--text-primary)]">Add your first branch</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-[var(--text-muted)]">
              Create a branch before adding trainers or admitting members.
            </p>
          </div>
          <Link
            to="/owner/branches"
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white"
          >
            Add branch
          </Link>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard
          label="Active members"
          value={stats.activeMembers}
          hint={`${stats.expiringSoon || 0} ending this week`}
          icon={Users}
          to="/owner/members/active"
          accent="teal"
        />
        <KpiCard
          label="Collected today"
          value={formatMoney(collectedToday.total)}
          hint={`${formatMoney(collectedToday.cash)} cash · ${formatMoney(collectedToday.online)} online`}
          icon={IndianRupee}
          to="/owner/payments"
          accent="success"
        />
        <Link
          to="/owner/payments"
          className="group col-span-2 block h-full rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-sm transition hover:border-brand-400/30 hover:bg-[var(--surface-elevated)] sm:col-span-1"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Cash / Online collected today
            </p>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-champagne/15 text-champagne">
              <Wallet size={16} />
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="min-w-0 rounded-xl bg-[var(--surface-muted)] px-2.5 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Cash
              </p>
              <p className="mt-0.5 break-words text-base font-semibold leading-6 tabular-nums text-[var(--text-primary)] sm:text-lg sm:leading-7">
                {formatMoney(collectedToday.cash)}
              </p>
            </div>
            <div className="min-w-0 rounded-xl bg-[var(--surface-muted)] px-2.5 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Online
              </p>
              <p className="mt-0.5 break-words text-base font-semibold leading-6 tabular-nums text-[var(--text-primary)] sm:text-lg sm:leading-7">
                {formatMoney(collectedToday.online)}
              </p>
            </div>
          </div>
          <p className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand-600 opacity-100 dark:text-brand-400 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
            View <ArrowUpRight size={12} />
          </p>
        </Link>
        <KpiCard
          label="Staff at the gym"
          value={`${stats.presentToday || 0} / ${stats.totalTrainers || 0}`}
          hint="Present today / total trainers"
          icon={MapPin}
          to="/owner/trainers/attendance"
          accent="warn"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Panel
          title="Ending soon"
          subtitle="Next 7 days"
          action={
            <div className="flex items-center gap-3">
              <Link to="/owner/alerts/send" className="text-xs font-medium text-brand-600 dark:text-brand-400">
                Send reminder
              </Link>
              <Link to="/owner/members/expiring" className="text-xs font-medium text-slate-400 hover:text-slate-200">
                See all
              </Link>
            </div>
          }
          padded={false}
        >
          {endingSoonMembers.length ? (
            <ul className="divide-y divide-[var(--surface-border)]">
              {endingSoonMembers.map((m) => (
                <li key={m._id || m.id}>
                  <Link
                    to="/owner/members/expiring"
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-[var(--surface-hover)]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">{m.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">{formatDate(m.expiryDate)}</p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      {daysLeftLabel(m.daysLeft)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <ListEmpty message="No memberships ending this week." />
          )}
        </Panel>

        <Panel
          title="Recent payments"
          subtitle="Latest collections"
          action={
            <Link to="/owner/payments" className="text-xs font-medium text-brand-600 dark:text-brand-400">
              See all
            </Link>
          }
          padded={false}
        >
          {recentPayments.length ? (
            <ul className="divide-y divide-[var(--surface-border)]">
              {recentPayments.map((p) => (
                <li key={p._id || p.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {p.memberName || p.memberId?.name || '?'}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {p.planName || (p.method === 'online' ? 'Online' : 'Cash')}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(p.amount)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <ListEmpty message="No payments recorded yet." />
          )}
        </Panel>

        <Panel
          title="Trainer attendance"
          subtitle="Checked in today"
          action={
            <Link to="/owner/trainers/attendance" className="text-xs font-medium text-brand-600 dark:text-brand-400">
              Attendance
            </Link>
          }
          padded={false}
        >
          {recentAttendance.length ? (
            <ul className="divide-y divide-[var(--surface-border)]">
              {recentAttendance.slice(0, 6).map((r) => (
                <li key={r._id || r.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {r.trainerId?.name || '?'}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--text-muted)]">
                      <Clock size={11} />
                      {r.checkInTime
                        ? `In at ${new Date(r.checkInTime).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: 'Asia/Kolkata',
                          })}`
                        : 'No check-in'}
                    </p>
                  </div>
                  <span className="shrink-0">{statusBadge(r.status)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <ListEmpty message="No trainers have checked in today." />
          )}
        </Panel>
      </div>

      <div className="mt-6">
        <Panel
          title="Recent admissions"
          subtitle="Latest members added, newest first"
          action={
            <Link to="/owner/admissions" className="text-sm font-medium text-brand-600 dark:text-brand-400">
              View all
            </Link>
          }
          padded={false}
        >
          <div className="p-5 pt-4">
            <DataTable
              rows={recentAdmissions}
              empty="No admissions yet. New members will show up here."
              columns={[
                {
                  key: 'name',
                  header: 'Member',
                  render: (r) => (
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-500/15 text-[11px] font-semibold text-brand-600 dark:text-brand-400">
                        {initials(r.name)}
                      </span>
                      <span className="font-medium text-[var(--text-primary)]">{r.name}</span>
                    </div>
                  ),
                },
                {
                  key: 'branch',
                  header: 'Branch',
                  render: (r) => <span className="text-slate-300">{r.branchId?.name || '?'}</span>,
                },
                {
                  key: 'added',
                  header: 'Added by',
                  render: (r) => (
                    <span className="text-slate-300">{r.createdByTrainerId?.name || 'Admin'}</span>
                  ),
                },
                {
                  key: 'date',
                  header: 'Date',
                  render: (r) => <span className="text-slate-300">{formatDate(r.createdAt)}</span>,
                },
              ]}
            />
          </div>
        </Panel>
      </div>

      <div className="mt-6">
        <Panel
          title="Trainer attendance today"
          subtitle="Who has checked in at the gym today"
          action={
            <Link to="/owner/trainers/attendance" className="text-sm font-medium text-brand-600 dark:text-brand-400">
              View all
            </Link>
          }
          padded={false}
        >
          <div className="p-5 pt-4">
            <DataTable
              rows={recentAttendance}
              empty="No trainers have checked in today."
              columns={[
                {
                  key: 'trainer',
                  header: 'Trainer',
                  render: (r) => (
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--text-muted)]">
                        {initials(r.trainerId?.name)}
                      </span>
                      <span className="font-medium text-[var(--text-primary)]">{r.trainerId?.name || '?'}</span>
                    </div>
                  ),
                },
                {
                  key: 'branch',
                  header: 'Branch',
                  render: (r) => <span className="text-slate-300">{r.branchId?.name || '?'}</span>,
                },
                {
                  key: 'in',
                  header: 'Check in',
                  render: (r) => (
                    <div className="min-w-[180px] text-slate-300">
                      <div>{formatDateTime(r.checkInTime)}</div>
                      <AttendanceLocation location={r.checkInLocation} compact />
                    </div>
                  ),
                },
                { key: 'status', header: 'Status', render: (r) => statusBadge(r.status) },
              ]}
            />
          </div>
        </Panel>
      </div>

      <div className="mt-6">
        <PaymentHistorySection />
      </div>
    </div>
  );
}
