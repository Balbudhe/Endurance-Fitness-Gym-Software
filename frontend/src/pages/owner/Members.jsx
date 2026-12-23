import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Eye, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { useBranch } from '../../context/BranchContext';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import PageHeader from '../../components/common/PageHeader';
import Pagination from '../../components/common/Pagination';
import Spinner from '../../components/common/Spinner';
import DataTable from '../../components/tables/DataTable';
import FilterBar, { FilterField } from '../../components/filters/FilterBar';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import AuthImage from '../../components/common/AuthImage';
import ImageLightbox from '../../components/common/ImageLightbox';
import { statusBadge } from '../../components/common/Badge';
import MemberRowActions from '../../components/members/MemberRowActions';
import MemberDetailsModal from '../../components/members/MemberDetailsModal';
import EditMemberModal from '../../components/members/EditMemberModal';
import RenewMembershipModal from '../../components/members/RenewMembershipModal';
import MobileCard, { MobileCardActions, MobileCardHeader, MobileCardMeta } from '../../components/mobile/MobileCard';
import { formatDate, initials, cn } from '../../utils/format';
import { trainerOptionLabel } from '../../utils/batches';

const presetFromPath = (path) => {
  if (path.endsWith('/active')) return { status: 'active', title: 'Active Members' };
  if (path.endsWith('/expiring')) return { status: 'expiring', title: 'Expiring Soon', expiringDays: '7' };
  if (path.endsWith('/expired')) return { status: 'expired', title: 'Expired Members' };
  return { status: '', title: 'All Members' };
};

export default function OwnerMembers() {
  const { selectedBranch, branches } = useBranch();
  const toast = useToast();
  const location = useLocation();
  const preset = presetFromPath(location.pathname);
  const [trainers, setTrainers] = useState([]);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [assigning, setAssigning] = useState(null);
  const [editing, setEditing] = useState(null);
  const [renewing, setRenewing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [assignedTrainerId, setAssignedTrainerId] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [kpi, setKpi] = useState({ activeMembers: 0, expiringSoon: 0, expired: 0 });
  const [filters, setFilters] = useState({
    search: '',
    createdByTrainerId: '',
    assignedTrainerId: '',
    status: preset.status,
    expiringDays: preset.expiringDays || '7',
    expiredSince: '',
    expiryOn: '',
    branchId: '',
    from: '',
    to: '',
  });
  const search = useDebounce(filters.search.trim());

  useEffect(() => {
    setFilters((f) => ({ ...f, status: preset.status, expiringDays: preset.expiringDays || f.expiringDays }));
    setPage(1);
  }, [preset.status, preset.expiringDays]);

  useEffect(() => {
    setPage(1);
  }, [search, filters.createdByTrainerId, filters.assignedTrainerId, filters.branchId, filters.status, filters.expiringDays, filters.expiredSince, filters.expiryOn, filters.from, filters.to, selectedBranch]);

  useEffect(() => {
    api.get('/trainers', { params: { limit: 100 } }).then(({ data }) => setTrainers(data.items || []));
    api.get('/reports/dashboard', {
      params: selectedBranch === 'ALL' && filters.branchId ? { branchId: filters.branchId } : {},
    }).then(({ data }) => {
      setKpi({
        activeMembers: data?.stats?.activeMembers || 0,
        expiringSoon: data?.stats?.expiringSoon || 0,
        expired: data?.stats?.expired || 0,
      });
    }).catch(() => {});
  }, [selectedBranch, filters.branchId]);

  const params = useMemo(() => {
    const p = { page, limit: 20 };
    if (search) p.search = search;
    if (filters.createdByTrainerId) p.createdByTrainerId = filters.createdByTrainerId;
    if (filters.assignedTrainerId) p.assignedTrainerId = filters.assignedTrainerId;
    if (filters.status) p.status = filters.status;
    if (filters.status === 'expiring') p.expiringDays = filters.expiringDays;
    if (filters.status === 'expired' && filters.expiredSince) p.expiredSince = filters.expiredSince;
    if (filters.expiryOn) p.expiryOn = filters.expiryOn;
    if (selectedBranch === 'ALL' && filters.branchId) p.branchId = filters.branchId;
    if (filters.from) p.from = filters.from;
    if (filters.to) p.to = filters.to;
    return p;
  }, [page, search, filters, selectedBranch]);

  const reloadMembers = async () => {
    const { data } = await api.get('/members', { params });
    setRows(data.items || []);
    setPagination(data.pagination);
  };

  const reloadKpi = async () => {
    try {
      const branchParams =
        selectedBranch === 'ALL' && filters.branchId ? { branchId: filters.branchId } : {};
      const { data } = await api.get('/reports/dashboard', { params: branchParams });
      setKpi({
        activeMembers: data?.stats?.activeMembers || 0,
        expiringSoon: data?.stats?.expiringSoon || 0,
        expired: data?.stats?.expired || 0,
      });
    } catch {
      /* keep the last counts */
    }
  };

  const removeMember = async () => {
    if (!deleting || removing) return;
    setRemoving(true);
    try {
      await api.delete(`/members/${deleting._id}`);
      toast.push('Member deleted');
      setDeleting(null);
      await Promise.all([reloadMembers(), reloadKpi()]);
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not delete member', 'error');
    } finally {
      setRemoving(false);
    }
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        await reloadMembers();
      } finally {
        setLoading(false);
      }
    };
    load();
    const onRefresh = () => load();
    window.addEventListener('app:refresh', onRefresh);
    return () => window.removeEventListener('app:refresh', onRefresh);
  }, [params]);

  const openAssign = (member) => {
    setAssigning(member);
    setAssignedTrainerId(member.assignedTrainerId?._id || '');
  };

  const openEdit = (member) => {
    setEditing(member);
  };

  const openRenew = (member) => {
    setRenewing(member);
  };

  const openView = (member) => {
    setViewing(member);
  };

  return (
    <div>
      <PageHeader
        title={preset.title}
        subtitle="Filters combine with the global branch selector"
        actions={
          <Link
            to="/owner/admissions/new"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600"
          >
            New admission
          </Link>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Link
          to="/owner/members/active"
          className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-4 transition hover:border-brand-400/40"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Active
          </p>
          <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{kpi.activeMembers}</p>
        </Link>
        <Link
          to="/owner/members/expiring"
          className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-4 transition hover:border-amber-400/40"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Ending soon
          </p>
          <p className="mt-2 text-2xl font-semibold text-amber-600 dark:text-amber-300">{kpi.expiringSoon}</p>
        </Link>
        <Link
          to="/owner/members/expired"
          className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-4 transition hover:border-rose-400/40"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Expired
          </p>
          <p className="mt-2 text-2xl font-semibold text-rose-600 dark:text-rose-300">{kpi.expired}</p>
        </Link>
      </div>

      <FilterBar>
        <FilterField label="Search">
          <input
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Name, mobile, email, or member ID"
            inputMode="search"
            autoComplete="off"
          />
        </FilterField>
        <FilterField label="Branch">
          <select value={selectedBranch === 'ALL' ? filters.branchId : ''} disabled={selectedBranch !== 'ALL'} onChange={(e) => setFilters({ ...filters, branchId: e.target.value })}>
            <option value="">{selectedBranch === 'ALL' ? 'All branches' : 'Scoped by header branch'}</option>
            {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
        </FilterField>
        <FilterField label="Added By Trainer">
          <select value={filters.createdByTrainerId} onChange={(e) => setFilters({ ...filters, createdByTrainerId: e.target.value })}>
            <option value="">All</option>
            {trainers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </FilterField>
        <FilterField label="Assigned Trainer">
          <select value={filters.assignedTrainerId} onChange={(e) => setFilters({ ...filters, assignedTrainerId: e.target.value })}>
            <option value="">All</option>
            {trainers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </FilterField>
        {!preset.status ? (
          <FilterField label="Status">
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="expiring">Expiring</option>
              <option value="expired">Expired</option>
              <option value="expiredToday">Expired today</option>
              <option value="inactive">Inactive</option>
            </select>
          </FilterField>
        ) : null}
        {(filters.status === 'expiring' || preset.status === 'expiring') ? (
          <FilterField label="Expiring within">
            <select value={['7', '15', '30'].includes(filters.expiringDays) ? filters.expiringDays : 'custom'} onChange={(e) => setFilters({ ...filters, expiringDays: e.target.value === 'custom' ? '10' : e.target.value })}>
              <option value="7">7 days</option>
              <option value="15">15 days</option>
              <option value="30">30 days</option>
              <option value="custom">Custom</option>
            </select>
          </FilterField>
        ) : null}
        {(filters.status === 'expiring' || preset.status === 'expiring') && !['7', '15', '30'].includes(filters.expiringDays) ? (
          <FilterField label="Custom days">
            <input type="number" min="1" value={filters.expiringDays} onChange={(e) => setFilters({ ...filters, expiringDays: e.target.value })} />
          </FilterField>
        ) : null}
        {preset.status === 'expired' ? (
          <FilterField label="Expired since (days)">
            <input type="number" min="0" value={filters.expiredSince} onChange={(e) => setFilters({ ...filters, expiredSince: e.target.value })} />
          </FilterField>
        ) : null}
        <FilterField label="Expiring on date">
          <input type="date" value={filters.expiryOn} onChange={(e) => setFilters({ ...filters, expiryOn: e.target.value })} />
        </FilterField>
        <FilterField label="Joined from">
          <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        </FilterField>
        <FilterField label="Joined to">
          <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </FilterField>
      </FilterBar>
      {selectedBranch === 'ALL' ? (
        <p className="mb-3 text-xs text-slate-500">Showing members across {branches.length} branches.</p>
      ) : null}
      {loading ? (
        <div className="flex min-h-40 items-center justify-center rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] py-10">
          <Spinner size={28} label="Loading members..." />
        </div>
      ) : (
        <>
          <DataTable
            rows={rows}
            mobileRender={(r) => (
              <MobileCard>
                <MobileCardHeader
                  title={r.name}
                  subtitle={`${r.memberCode || '—'} · ${r.phone || 'No phone'}`}
                  meta={statusBadge(r.status === 'inactive' ? 'inactive' : r.membershipStatus || r.status)}
                  avatar={
                    r.profilePhoto ? (
                      <button
                        type="button"
                        onClick={() => setLightbox({ src: r.profilePhoto, alt: r.name || 'Member photo' })}
                        className="overflow-hidden rounded-full"
                      >
                        <AuthImage src={r.profilePhoto} alt={r.name} className="h-12 w-12 rounded-full object-cover" />
                      </button>
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                        {initials(r.name)}
                      </div>
                    )
                  }
                />
                <MobileCardMeta
                  items={[
                    { label: 'Branch', value: r.branchId?.name },
                    { label: 'Plan', value: r.membershipId?.membershipPlanId?.name },
                    { label: 'Expiry', value: formatDate(r.expiryDate) },
                  ]}
                />
                <MobileCardActions>
                  <div className="grid w-full grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openView(r)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 text-[12px] font-semibold text-[var(--text-primary)]"
                    >
                      <Eye size={14} />
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => openRenew(r)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 text-[12px] font-semibold text-[var(--text-primary)]"
                    >
                      <RefreshCw size={14} />
                      Renew
                    </button>
                    <MemberRowActions
                      member={r}
                      compact
                      onEdit={openEdit}
                      onRenew={openRenew}
                      onAssign={openAssign}
                      onDelete={setDeleting}
                      onChanged={reloadMembers}
                    />
                  </div>
                </MobileCardActions>
              </MobileCard>
            )}
            columns={[
              {
                key: 'photo',
                header: 'Photo',
                render: (r) =>
                  r.profilePhoto ? (
                    <button
                      type="button"
                      onClick={() => setLightbox({ src: r.profilePhoto, alt: r.name || 'Member photo' })}
                      className="block overflow-hidden rounded-full p-0 transition hover:ring-2 hover:ring-brand-500/40"
                      title="View photo"
                    >
                      <AuthImage
                        src={r.profilePhoto}
                        alt={r.name}
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    </button>
                  ) : (
                    <div
                      className={cn(
                        'flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white'
                      )}
                    >
                      {initials(r.name)}
                    </div>
                  ),
              },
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
              { key: 'plan', header: 'Membership', render: (r) => r.membershipId?.membershipPlanId?.name || '—' },
              { key: 'exp', header: 'Expiry', render: (r) => formatDate(r.expiryDate) },
              { key: 'status', header: 'Status', render: (r) => statusBadge(r.status === 'inactive' ? 'inactive' : r.membershipStatus || r.status) },
              {
                key: 'actions',
                header: 'Actions',
                className: 'members-actions-col',
                render: (r) => (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openView(r)}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 text-[12px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                    >
                      <Eye size={14} />
                      View
                    </button>
                    <MemberRowActions
                      member={r}
                      onEdit={openEdit}
                      onRenew={openRenew}
                      onAssign={openAssign}
                      onDelete={setDeleting}
                      onChanged={reloadMembers}
                    />
                  </div>
                ),
              },
            ]}
          />
          <Pagination pagination={pagination} onPage={setPage} />
          <MemberDetailsModal
            open={!!viewing}
            member={viewing}
            onClose={() => setViewing(null)}
            onPhoto={setLightbox}
          />
          <EditMemberModal
            open={!!editing}
            member={editing}
            allowAssignTrainer
            onClose={() => setEditing(null)}
            onSaved={async () => {
              setEditing(null);
              await reloadMembers();
            }}
          />
          <RenewMembershipModal
            open={!!renewing}
            member={renewing}
            onClose={() => setRenewing(null)}
            onRenewed={async () => {
              setRenewing(null);
              await Promise.all([reloadMembers(), reloadKpi()]);
            }}
          />
          <Modal open={!!assigning} title="Assign trainer" onClose={() => setAssigning(null)}>
            <p className="mb-3 text-sm text-[var(--text-primary)]">
              {assigning?.name} · {assigning?.branchId?.name}
            </p>
            <select className="w-full" value={assignedTrainerId} onChange={(e) => setAssignedTrainerId(e.target.value)}>
              <option value="">Select trainer in this branch</option>
              {trainers
                .filter((t) => !assigning?.branchId?._id || t.branchId?._id === assigning.branchId._id || t.branchId === assigning.branchId._id)
                .map((t) => <option key={t._id} value={t._id}>{trainerOptionLabel(t)}</option>)}
            </select>
            <button
              type="button"
              className="mt-4 min-h-11 w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-600"
              onClick={async () => {
                try {
                  await api.patch(`/members/${assigning._id}/assign-trainer`, { assignedTrainerId });
                  toast.push('Trainer assigned');
                  setAssigning(null);
                  await reloadMembers();
                } catch (error) {
                  toast.push(error.response?.data?.message || 'Could not assign', 'error');
                }
              }}
            >
              Save assignment
            </button>
          </Modal>
          <ImageLightbox
            open={!!lightbox}
            src={lightbox?.src}
            alt={lightbox?.alt}
            onClose={() => setLightbox(null)}
          />
          <ConfirmDialog
            open={!!deleting}
            title="Delete member"
            message={
              deleting
                ? `Delete ${deleting.name}? This removes the member and their membership. Payment history stays available.`
                : ''
            }
            confirmLabel={removing ? 'Deleting...' : 'Delete member'}
            danger
            onConfirm={removeMember}
            onClose={() => {
              if (!removing) setDeleting(null);
            }}
          />
        </>
      )}
    </div>
  );
}
