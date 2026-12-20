import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserPlus,
  Dumbbell,
  CreditCard,
  Building2,
  BarChart3,
  Settings,
  ChevronDown,
  Bell,
  MessageSquare,
  ClipboardList,
  Cake,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../utils/format';
import BrandLogo from '../brand/BrandLogo';

const ownerGroups = [
  {
    label: 'Gym',
    items: [
      { to: '/owner/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      {
        label: 'Members',
        icon: Users,
        children: [
          { to: '/owner/members', label: 'All Members' },
          { to: '/owner/members/active', label: 'Active' },
          { to: '/owner/members/expiring', label: 'Expiring Soon' },
          { to: '/owner/members/expired', label: 'Expired' },
        ],
      },
      { to: '/owner/birthdays', label: 'Birthdays', icon: Cake },
      { to: '/owner/admissions', label: 'Admissions', icon: UserPlus },
      {
        label: 'Memberships',
        icon: CreditCard,
        children: [
          { to: '/owner/memberships/plans', label: 'Plans' },
          { to: '/owner/payments', label: 'Payments' },
        ],
      },
      { to: '/owner/branches', label: 'Branches', icon: Building2 },
      {
        label: 'Reports',
        icon: BarChart3,
        children: [
          { to: '/owner/reports/members', label: 'Members' },
          { to: '/owner/reports/admissions', label: 'Admissions' },
          { to: '/owner/reports/trainers', label: 'Trainers' },
          { to: '/owner/reports/attendance', label: 'Attendance' },
        ],
      },
    ],
  },
  {
    label: 'Staff',
    items: [
      { to: '/owner/trainers/attendance', label: 'Attendance', icon: ClipboardList },
      {
        label: 'Trainers',
        icon: Dumbbell,
        children: [
          { to: '/owner/trainers', label: 'All Trainers' },
          { to: '/owner/trainers/performance', label: 'Performance' },
        ],
      },
    ],
  },
  {
    label: 'Alerts',
    items: [
      { to: '/owner/alerts/send', label: 'Send alert', icon: Bell },
      { to: '/owner/alerts/sent', label: 'Sent alerts', icon: MessageSquare },
    ],
  },
  {
    label: 'Settings',
    items: [{ to: '/owner/settings', label: 'Settings', icon: Settings }],
  },
];

const trainerNav = [
  { to: '/trainer/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/trainer/members', label: 'My Members', icon: Users },
  { to: '/trainer/birthdays', label: 'Birthdays', icon: Cake },
  { to: '/trainer/admissions/new', label: 'New Admission', icon: UserPlus },
  {
    label: 'Memberships',
    icon: CreditCard,
    children: [
      { to: '/trainer/memberships/active', label: 'Active' },
      { to: '/trainer/memberships/expiring', label: 'Expiring Soon' },
      { to: '/trainer/memberships/expired', label: 'Expired' },
    ],
  },
  { to: '/trainer/attendance', label: 'Attendance', icon: Dumbbell },
  {
    label: 'Alerts',
    icon: Bell,
    children: [
      { to: '/trainer/alerts/send', label: 'Send alert' },
      { to: '/trainer/alerts/sent', label: 'Sent alerts' },
    ],
  },
  { to: '/trainer/profile', label: 'Profile', icon: Settings },
];

function Item({ to, label, icon: Icon, onClick }) {
  return (
    <NavLink
      to={to}
      end={to.endsWith('/dashboard') || to.endsWith('/members') || to.endsWith('/trainers')}
      onClick={onClick}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition',
          isActive
            ? 'bg-zinc-900/5 text-zinc-900 dark:bg-white/8 dark:text-zinc-50'
            : 'text-zinc-500 hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-100'
        )
      }
    >
      {Icon ? <Icon size={16} className="shrink-0 opacity-80" /> : <span className="w-4" />}
      {label}
    </NavLink>
  );
}

function Group({ item, onClick }) {
  const location = useLocation();
  const openByDefault = item.children.some((c) => location.pathname.startsWith(c.to));
  const [open, setOpen] = useState(openByDefault);
  const Icon = item.icon;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-100"
      >
        <span className="flex items-center gap-3">
          <Icon size={16} className="shrink-0 opacity-80" />
          {item.label}
        </span>
        <ChevronDown size={14} className={cn('transition', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="ml-4 mt-1 space-y-1 border-l border-zinc-200 pl-3 dark:border-white/10">
          {item.children.map((child) => (
            <Item key={child.to} {...child} onClick={onClick} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SectionLabel({ children }) {
  return (
    <p className="mb-1.5 mt-4 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400 first:mt-0 dark:text-zinc-500">
      {children}
    </p>
  );
}

export default function Sidebar({ role, onNavigate }) {
  const { user } = useAuth();
  const gymName = user?.gymName || 'Gym';

  return (
    <aside className="flex h-full w-64 flex-col border-r border-[var(--surface-border)] bg-[var(--surface-card)]/80 backdrop-blur-sm">
      <div className="flex items-center gap-3 border-b border-[var(--surface-border)] px-4 py-4">
        <BrandLogo
          variant="mark"
          alt=""
          className="h-11 w-11 shrink-0 rounded-xl bg-black object-contain ring-1 ring-[#d4af37]/40"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            {gymName}
          </p>
          <p className="truncate text-[11px] font-medium uppercase tracking-[0.16em] text-[#9a781f] dark:text-[#d4af37]">
            Fitness Club
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
        {role === 'OWNER'
          ? ownerGroups.map((group) => (
              <div key={group.label}>
                <SectionLabel>{group.label}</SectionLabel>
                <div className="space-y-0.5">
                  {group.items.map((item) =>
                    item.children ? (
                      <Group key={item.label} item={item} onClick={onNavigate} />
                    ) : (
                      <Item key={item.to + item.label} {...item} onClick={onNavigate} />
                    )
                  )}
                </div>
              </div>
            ))
          : trainerNav.map((item) =>
              item.children ? (
                <Group key={item.label} item={item} onClick={onNavigate} />
              ) : (
                <Item key={item.to} {...item} onClick={onNavigate} />
              )
            )}
      </nav>
    </aside>
  );
}
