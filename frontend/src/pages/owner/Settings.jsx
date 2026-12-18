import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Camera, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import PageHeader from '../../components/common/PageHeader';
import FormField from '../../components/forms/FormField';
import PasswordInput from '../../components/forms/PasswordInput';
import AuthImage from '../../components/common/AuthImage';
import { initials } from '../../utils/format';

export default function Settings() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const [gym, setGym] = useState(null);
  const [photo, setPhoto] = useState(user?.profilePhoto || null);
  const [uploading, setUploading] = useState(false);
  const gymForm = useForm();
  const passwordForm = useForm();

  useEffect(() => {
    api.get('/settings').then(({ data }) => {
      setGym(data.gym);
      gymForm.reset(data.gym);
      setPhoto(data.profilePhoto || null);
    });
  }, []);

  const saveGym = async (values) => {
    try {
      const { data } = await api.put('/settings', values);
      setGym(data.gym);
      setUser({
        ...user,
        gymName: data.gym.name,
        name: data.gym.ownerName,
        paymentsEnabled: Boolean(data.gym.paymentsEnabled),
        profilePhoto: photo,
      });
      toast.push('Settings saved');
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not save', 'error');
    }
  };

  const savePassword = async (values) => {
    try {
      await api.post('/auth/change-password', values);
      passwordForm.reset();
      toast.push('Password updated');
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not update password', 'error');
    }
  };

  const onPickPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.push('Choose an image file', 'error');
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('profilePhoto', file);
      const { data } = await api.post('/settings/photo', form);
      setPhoto(data.profilePhoto);
      setUser({ ...user, profilePhoto: data.profilePhoto });
      toast.push('Profile photo updated');
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not upload photo', 'error');
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async () => {
    setUploading(true);
    try {
      await api.delete('/settings/photo');
      setPhoto(null);
      setUser({ ...user, profilePhoto: null });
      toast.push('Profile photo removed');
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not remove photo', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Settings" subtitle="Gym profile only. Database credentials are never shown." />
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <form className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" onSubmit={gymForm.handleSubmit(saveGym)}>
          <h2 className="text-sm font-semibold text-slate-900">Gym profile</h2>

          <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-brand-500/15">
              {photo ? (
                <AuthImage src={photo} alt={user?.name || 'Owner'} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-sm font-semibold text-brand-700">
                  {initials(user?.name || gym?.ownerName)}
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800">Profile photo</p>
              <p className="mt-0.5 text-xs text-slate-500">JPG or PNG, up to 5 MB. Shown in the header.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                >
                  <Camera size={13} />
                  {uploading ? 'Uploading...' : photo ? 'Change photo' : 'Add photo'}
                </button>
                {photo ? (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={removePhoto}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-60"
                  >
                    <Trash2 size={13} />
                    Remove
                  </button>
                ) : null}
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={onPickPhoto}
            />
          </div>

          <FormField label="Gym name"><input {...gymForm.register('name')} /></FormField>
          <FormField label="Owner name"><input {...gymForm.register('ownerName')} /></FormField>
          <FormField label="Phone"><input inputMode="tel" {...gymForm.register('phone')} /></FormField>
          <FormField label="Login email"><input value={gym?.email || ''} disabled /></FormField>
          <FormField label="Gym code"><input value={gym?.slug || ''} disabled /></FormField>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 px-0 py-0 accent-slate-900"
              checked={Boolean(gymForm.watch('paymentsEnabled'))}
              onChange={(e) => gymForm.setValue('paymentsEnabled', e.target.checked, { shouldDirty: true })}
            />
            <span>
              <span className="block font-medium text-slate-800">Allow cash and online membership payments</span>
              <span className="mt-1 block text-xs text-slate-500">
                When on, admissions collect cash or online payment. All payment records are visible only to the owner.
              </span>
            </span>
          </label>
          <button type="submit" className="min-h-11 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white sm:w-auto">Save</button>
        </form>
        <form className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" onSubmit={passwordForm.handleSubmit(savePassword)}>
          <h2 className="text-sm font-semibold text-slate-900">Change password</h2>
          <FormField label="Current password"><PasswordInput {...passwordForm.register('currentPassword', { required: true })} /></FormField>
          <FormField label="New password"><PasswordInput {...passwordForm.register('newPassword', { required: true, minLength: 8 })} /></FormField>
          <button type="submit" className="min-h-11 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white sm:w-auto">Update password</button>
        </form>
      </div>
    </div>
  );
}
