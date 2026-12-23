import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import FormField from '../../components/forms/FormField';
import PasswordInput from '../../components/forms/PasswordInput';
import AuthShell from '../../components/auth/AuthShell';
import { haptic } from '../../utils/haptics';

export default function Login() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm();

  if (user) {
    return (
      <Navigate
        to={user.role === 'OWNER' ? '/owner/dashboard' : '/trainer/dashboard'}
        replace
      />
    );
  }

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      const next = await login(values);
      haptic([12, 40, 12]);
      toast.push('Signed in');
      navigate(next.role === 'OWNER' ? '/owner/dashboard' : '/trainer/dashboard');
    } catch (error) {
      haptic(40);
      const status = error.response?.status;
      const message = !error.response || status === 408 || status >= 500
        ? 'Server is starting up. Please try again in a moment.'
        : error.response?.data?.message || 'Login failed';
      toast.push(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      showBack={false}
      title={
        <>
          Run your gym
          <span className="hidden lg:inline">
            <br />
            from one place
          </span>
        </>
      }
      subtitle="Sign in with your email and password to manage members, attendance, and trainers."
      highlights={[
        'Member admissions & renewals',
        'Live attendance with photo proof',
        'Owner & trainer workspaces',
      ]}
    >
      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="mb-4">
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use your gym credentials to continue.</p>
        </div>

        <div className="space-y-3">
          <FormField label="Email" error={errors.email?.message}>
            <input
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoComplete="email"
              {...register('email', { required: 'Required' })}
            />
          </FormField>
          <FormField label="Password" error={errors.password?.message}>
            <PasswordInput
              autoComplete="current-password"
              {...register('password', { required: 'Required' })}
            />
          </FormField>
        </div>

        <div className="mt-2 text-right">
          <Link to="/forgot-password" className="text-sm font-medium text-brand-700 hover:text-brand-800 dark:text-[#d4af37] dark:hover:text-[#e6d39a]">
            Forgot password?
          </Link>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-4 w-full rounded-xl bg-[#0c0c0c] py-3 text-sm font-semibold text-[#f3e6c0] ring-1 ring-[#d4af37]/45 transition hover:bg-black active:scale-[0.99] disabled:opacity-60"
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>

        <p className="mt-4 text-center text-sm text-slate-500">
          New gym?{' '}
          <Link className="font-medium text-brand-700 hover:text-brand-800 dark:text-[#d4af37] dark:hover:text-[#e6d39a]" to="/signup">
            Create an account
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
