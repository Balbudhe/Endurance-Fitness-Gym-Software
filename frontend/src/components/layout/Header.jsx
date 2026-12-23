import { ChevronsUpDown, LogOut, Menu } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBranch } from '../../context/BranchContext';
import { useToast } from '../../context/ToastContext';
import { useTrainerShift } from '../../context/TrainerShiftContext';
import ThemeToggle from '../common/ThemeToggle';
import OwnerNotificationBell from './OwnerNotificationBell';
import AuthImage from '../common/AuthImage';
import BrandLogo from '../brand/BrandLogo';
import { initials } from '../../utils/format';
import { haptic } from '../../utils/haptics';

const crumbLabel = (segment) => {
  const map = {
    owner: 'Gym',
    trainer: 'Trainer',
    dashboard: 'Dashboard',
    members: 'Members',
    birthdays: 'Birthdays',
    active: 'Active',
    expiring: 'Expiring',
    expired: 'Expired',
    admissions: 'Admissions',
    new: 'New',
    trainers: 'Trainers',
    attendance: 'Attendance',
    performance: 'Performance',
    memberships: 'Memberships',
    plans: 'Plans',
    payments: 'Payments',
    branches: 'Branches',
    reports: 'Reports',
    alerts: 'Alerts',
    send: 'Send alert',
    sent: 'Sent alerts',
    settings: 'Settings',
    profile: 'Profile',
  };
  return map[segment] || segment.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

function useBreadcrumb() {
  const { pathname } = useLocation();
  const parts = pathname.split('/').filter(Boolean);
  if (!parts.length) return 'Gym';
  const root = parts[0] === 'trainer' ? 'Trainer' : 'Gym';
  const rest = parts.slice(1).map(crumbLabel);
  if (!rest.length) return root;
  return `${root} / ${rest[rest.length - 1]}`;
}

export default function Header({ onMenu, mobileApp = false }) {
  const { user, logout } = useAuth();
  const toast = useToast();
  const shift = useTrainerShift();
  const branch = useBranch();
  const crumb = useBreadcrumb();
  const isOwner = user?.role === 'OWNER';
  const logoutLocked = user?.role === 'TRAINER' && !!shift?.onShift;

  const handleLogout = async () => {
    if (logoutLocked) {
      toast.push('Check out before logging out. The owner is notified if you leave during a shift.', 'error');
      return;
    }
    try {
      haptic(10);
      await logout();
    } catch (error) {
      if (error.code === 'SHIFT_LOCK') {
        toast.push(error.message, 'error');
        return;
      }
      toast.push(error.message || 'Could not log out', 'error');
    }
  };

  return (
    <header className="app-header sticky top-0 z-30 border-b border-[var(--surface-border)] bg-[var(--surface-card)]/80 px-4 py-3 backdrop-blur lg:static lg:px-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {!mobileApp ? (
            <button
              type="button"
              className="rounded-xl border border-[var(--surface-border)] p-2 text-[var(--text-primary)] lg:hidden"
              onClick={onMenu}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
          ) : null}
          <BrandLogo
            variant="mark"
            className="h-9 w-9 shrink-0 rounded-lg bg-black object-contain ring-1 ring-[#d4af37]/35 lg:hidden"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium tracking-tight text-[var(--text-primary)]">
              {crumb}
            </p>
            {isOwner && branch?.currentBranch ? (
              <p className="truncate text-xs text-[var(--text-primary)]">
                Branch: {branch.currentBranch.name}
              </p>
            ) : user?.branchName ? (
              <p className="truncate text-xs text-[var(--text-primary)]">
                Branch: {user.branchName}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          {isOwner ? <OwnerNotificationBell /> : null}

          {isOwner ? (
            <label className="hidden min-w-0 items-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-2.5 py-2 text-sm sm:flex sm:max-w-[260px] sm:px-3">
              <span className="hidden shrink-0 text-[var(--text-primary)] md:inline">Branch</span>
              <select
                className="min-h-0 w-full min-w-0 max-w-[9rem] truncate border-0 bg-transparent p-0 text-sm text-[var(--text-primary)] shadow-none focus:ring-0 lg:max-w-[11rem]"
                value={branch.selectedBranch}
                onChange={(e) => branch.selectBranch(e.target.value)}
                aria-label="Select branch"
              >
                <option value="ALL">All Branches</option>
                {branch.branches.map((item) => (
                  <option key={item._id} value={item._id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <ChevronsUpDown size={14} className="shrink-0 text-[var(--text-primary)]" />
            </label>
          ) : null}

          <div className="flex items-center gap-1.5">
            <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-[#d4af37]/15 text-xs font-semibold text-[#8a6a16] ring-1 ring-[#d4af37]/30 dark:text-[#d4af37]">
              {user?.profilePhoto ? (
                <AuthImage src={user.profilePhoto} alt={user?.name || 'Profile'} className="h-full w-full object-cover" />
              ) : (
                initials(user?.name)
              )}
            </div>
            <button
              type="button"
              className="rounded-xl p-2 text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              onClick={handleLogout}
              title={logoutLocked ? 'Check out before logging out' : 'Logout'}
              aria-label="Logout"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </div>

      {isOwner ? (
        <div className="mt-3 w-full sm:hidden">
          <select
            className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] shadow-none"
            value={branch.selectedBranch}
            onChange={(e) => branch.selectBranch(e.target.value)}
            aria-label="Select branch"
          >
            <option value="ALL">All Branches</option>
            {branch.branches.map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </header>
  );
}
