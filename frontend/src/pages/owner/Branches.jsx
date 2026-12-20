import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import {
  Building2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
  UserCheck,
  Clock3,
  UserX,
} from 'lucide-react';
import api from '../../services/api';
import { useBranch } from '../../context/BranchContext';
import { useToast } from '../../context/ToastContext';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import FormField from '../../components/forms/FormField';
import EmptyState from '../../components/common/EmptyState';
import BranchLocationPicker from '../../components/branches/BranchLocationPicker';
import { statusBadge } from '../../components/common/Badge';
import { cn } from '../../utils/format';
import { getPrecisePosition } from '../../utils/geolocation';
import { buildGoogleMapsUrl, extractGoogleMapsUrl, parseGoogleMapsUrl } from '../../utils/googleMapsUrl';

const emptyLocation = () => ({
  lat: null,
  lng: null,
  accuracy: null,
  address: '',
  mapsUrl: '',
});

export default function Branches() {
  const { branches, reloadBranches } = useBranch();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [applyingMaps, setApplyingMaps] = useState(false);
  const [mapsUrlInput, setMapsUrlInput] = useState('');
  const [locationMethod, setLocationMethod] = useState('gps');
  const [location, setLocation] = useState(emptyLocation());
  const { register, handleSubmit, reset, formState: { errors } } = useForm();

  const stats = useMemo(() => {
    const active = branches.filter((b) => b.status === 'active').length;
    const members = branches.reduce((sum, b) => sum + (b.counts?.members || 0), 0);
    const trainers = branches.reduce((sum, b) => sum + (b.counts?.trainers || 0), 0);
    return {
      total: branches.length,
      active,
      members,
      trainers,
    };
  }, [branches]);

  const openCreate = () => {
    setEditing(null);
    setLocation(emptyLocation());
    setMapsUrlInput('');
    setLocationMethod('gps');
    reset({ geofenceMeters: 200 });
    setOpen(true);
  };

  const openEdit = (branch) => {
    setEditing(branch);
    const mapsUrl =
      branch.location?.mapsUrl ||
      (branch.location?.lat != null
        ? buildGoogleMapsUrl(branch.location.lat, branch.location.lng)
        : '');
    const usedMapsLink = Boolean(branch.location?.mapsUrl);
    setLocation({
      lat: branch.location?.lat ?? null,
      lng: branch.location?.lng ?? null,
      accuracy: branch.location?.accuracy ?? null,
      address: branch.location?.address || '',
      mapsUrl,
    });
    setMapsUrlInput(mapsUrl);
    setLocationMethod(usedMapsLink ? 'maps' : 'gps');
    reset({
      name: branch.name || '',
      branchCode: branch.branchCode || '',
      city: branch.city || '',
      state: branch.state || '',
      pincode: branch.pincode || '',
      geofenceMeters: branch.geofenceMeters || 200,
    });
    setOpen(true);
  };

  const closeModal = () => {
    setOpen(false);
    setEditing(null);
    setLocation(emptyLocation());
    setMapsUrlInput('');
    setLocationMethod('gps');
    reset({});
  };

  const captureLocation = async () => {
    setLocating(true);
    try {
      const point = await getPrecisePosition({ timeoutMs: 22000, targetAccuracy: 40 });
      const url = buildGoogleMapsUrl(point.lat, point.lng);
      setLocation({
        lat: point.lat,
        lng: point.lng,
        accuracy: point.accuracy,
        address: '',
        mapsUrl: url,
      });
      setMapsUrlInput(url);
      setLocationMethod('gps');
      toast.push('Branch GPS captured');
    } catch (error) {
      toast.push(error.message || 'Could not capture location', 'error');
    } finally {
      setLocating(false);
    }
  };

  const applyMapsUrl = async () => {
    const raw = mapsUrlInput.trim();
    if (!raw) {
      toast.push('Paste a Google Maps link first', 'error');
      return;
    }

    const mapsUrl = extractGoogleMapsUrl(raw) || raw;
    const parsed = parseGoogleMapsUrl(raw);
    if (parsed) {
      setLocation({
        lat: parsed.lat,
        lng: parsed.lng,
        accuracy: null,
        address: '',
        mapsUrl,
      });
      setMapsUrlInput(mapsUrl);
      setLocationMethod('maps');
      toast.push('Location set from Google Maps link');
      return;
    }

    setApplyingMaps(true);
    try {
      const { data } = await api.post('/branches/resolve-maps-url', { mapsUrl: raw });
      if (!data?.location?.lat) {
        throw new Error(data?.message || 'Could not read coordinates from that link');
      }
      setLocation({
        lat: data.location.lat,
        lng: data.location.lng,
        accuracy: null,
        address: data.location.address || '',
        mapsUrl,
      });
      setMapsUrlInput(mapsUrl);
      setLocationMethod('maps');
      toast.push('Location set from Google Maps link');
    } catch (error) {
      toast.push(
        error.response?.data?.message ||
          error.message ||
          'Could not read that Google Maps link. Open the place and copy the full share URL.',
        'error'
      );
    } finally {
      setApplyingMaps(false);
    }
  };

  const save = async (values) => {
    const hasCoords = location.lat != null && location.lng != null;
    const hasMapsUrl = Boolean(mapsUrlInput.trim() || location.mapsUrl);
    if (!hasCoords && !hasMapsUrl) {
      toast.push('Use current location or paste a Google Maps link', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...values,
        latitude: location.lat,
        longitude: location.lng,
        accuracy: location.accuracy,
        locationAddress: location.address || undefined,
        mapsUrl: mapsUrlInput.trim() || location.mapsUrl || undefined,
        geofenceMeters: Number(values.geofenceMeters) || 200,
      };
      if (editing) await api.put(`/branches/${editing._id}`, payload);
      else await api.post('/branches', payload);
      toast.push(editing ? 'Branch updated' : 'Branch added');
      closeModal();
      reloadBranches();
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not save branch', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async () => {
    await api.patch(`/branches/${confirm._id}/status`);
    toast.push('Branch status updated');
    setConfirm(null);
    reloadBranches();
  };

  const removeBranch = async () => {
    if (!deleting || removing) return;
    setRemoving(true);
    try {
      await api.delete(`/branches/${deleting._id}`);
      toast.push('Branch deleted');
      setDeleting(null);
      reloadBranches();
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not delete branch', 'error');
    } finally {
      setRemoving(false);
    }
  };

  const locationReady = location.lat != null && location.lng != null;
  const canSave = locationReady || Boolean(mapsUrlInput.trim());

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Locations
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Branches</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage every physical location under your gym. GPS is used for trainer check-in geofencing.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
        >
          <Plus size={16} />
          Add branch
        </button>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Total branches</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Active</p>
          <p className="mt-2 text-2xl font-semibold text-brand-700">{stats.active}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Total trainers</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{stats.trainers}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Total members</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{stats.members}</p>
        </div>
      </div>

      {!branches.length ? (
        <EmptyState
          title="No branches yet"
          description="Add your first branch to start assigning trainers and admitting members."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {branches.map((branch) => (
            <div
              key={branch._id}
              className={cn(
                'rounded-2xl border bg-white p-5 shadow-sm transition',
                branch.status === 'active'
                  ? 'border-slate-200 hover:border-slate-300 hover:shadow-md'
                  : 'border-slate-200 opacity-80'
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <Building2 size={18} />
                  </div>
                  <div className="min-w-0">
                    <Link
                      to={`/owner/branches/${branch._id}`}
                      className="block truncate text-lg font-semibold text-slate-900 hover:text-brand-700"
                    >
                      {branch.name}
                    </Link>
                    <p className="mt-0.5 text-xs font-medium uppercase tracking-wide text-slate-400">
                      {branch.branchCode || 'No code'}
                    </p>
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-500">
                      <MapPin size={14} className="shrink-0 text-slate-400" />
                      <span>
                        {[branch.city, branch.state, branch.pincode].filter(Boolean).join(', ') ||
                          'City not set'}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {branch.location?.lat != null
                        ? `GPS set · geofence ${branch.geofenceMeters || 200}m`
                        : 'GPS not set — trainers cannot be geofenced'}
                    </p>
                  </div>
                </div>
                {statusBadge(branch.status)}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
                  <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    <Users size={12} />
                    Trainers
                  </p>
                  <p className="mt-1 text-lg font-semibold text-slate-900">
                    {branch.counts?.trainers ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
                  <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    <UserCheck size={12} />
                    Active
                  </p>
                  <p className="mt-1 text-lg font-semibold text-slate-900">
                    {branch.counts?.activeMembers ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
                  <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    <Clock3 size={12} />
                    Expiring
                  </p>
                  <p className="mt-1 text-lg font-semibold text-amber-700">
                    {branch.counts?.expiringMembers ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
                  <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    <UserX size={12} />
                    Expired
                  </p>
                  <p className="mt-1 text-lg font-semibold text-red-600">
                    {branch.counts?.expiredMembers ?? 0}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <Link
                  to={`/owner/branches/${branch._id}`}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  View details
                </Link>
                <button
                  type="button"
                  onClick={() => openEdit(branch)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <Pencil size={14} />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setConfirm(branch)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-50"
                >
                  {branch.status === 'active' ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(branch)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
                >
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={open}
        title={editing ? 'Edit branch' : 'Add branch'}
        onClose={closeModal}
        wide
      >
        <form onSubmit={handleSubmit(save)} className="space-y-4">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                Step 1 · Branch profile
              </p>
              <h3 className="mt-1 text-base font-semibold tracking-tight text-slate-900">
                Basic details
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Name and address used across admissions, trainers, and reports.
              </p>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              <FormField label="Branch name" error={errors.name?.message}>
                <input
                  placeholder="Pune Main Branch"
                  {...register('name', { required: 'Required' })}
                />
              </FormField>
              <FormField label="Branch code">
                <input placeholder="Auto if empty (e.g. BR001)" {...register('branchCode')} />
              </FormField>
              <FormField label="City">
                <input placeholder="Pune" {...register('city')} />
              </FormField>
              <FormField label="State">
                <input placeholder="Maharashtra" {...register('state')} />
              </FormField>
              <div className="sm:col-span-2 sm:max-w-xs">
                <FormField label="Pincode">
                  <input placeholder="411001" {...register('pincode')} />
                </FormField>
              </div>
            </div>
          </section>

          <BranchLocationPicker
            method={locationMethod}
            onMethodChange={setLocationMethod}
            location={location}
            mapsUrlInput={mapsUrlInput}
            onMapsUrlChange={setMapsUrlInput}
            locating={locating}
            applyingMaps={applyingMaps}
            onCaptureGps={captureLocation}
            onApplyMapsUrl={applyMapsUrl}
            geofenceRegister={register('geofenceMeters')}
          />

          <div className="sticky bottom-0 -mx-1 flex gap-2 border-t border-slate-100 bg-white/95 px-1 pt-4 backdrop-blur">
            <button
              type="button"
              onClick={closeModal}
              className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !canSave}
              className="flex-[1.4] rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : editing
                  ? 'Save branch'
                  : locationReady
                    ? 'Create branch'
                    : 'Set location to continue'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        title="Change branch status"
        message="Deactivated branches remain in history but should not be used for new admissions."
        onClose={() => setConfirm(null)}
        onConfirm={toggle}
      />

      <ConfirmDialog
        open={!!deleting}
        title="Delete branch"
        message={
          deleting
            ? `Delete ${deleting.name}? This cannot be undone. Branches with trainers, members, or history cannot be deleted — deactivate those instead.`
            : ''
        }
        confirmLabel={removing ? 'Deleting...' : 'Delete branch'}
        danger
        onConfirm={removeBranch}
        onClose={() => {
          if (!removing) setDeleting(null);
        }}
      />
    </div>
  );
}
