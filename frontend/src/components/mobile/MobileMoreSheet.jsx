import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { haptic } from '../../utils/haptics';

export default function MobileMoreSheet({ open, title = 'More', links = [], onClose }) {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true">
      <button
        type="button"
        className="absolute inset-0 z-0 bg-zinc-950/45 backdrop-blur-[1px] dark:bg-black/60"
        aria-label="Close menu"
        onClick={onClose}
      />
      <div className="absolute inset-x-0 bottom-0 z-10 max-h-[78dvh] overflow-hidden rounded-t-3xl bg-[var(--surface-card)] shadow-2xl animate-fade-up dark:shadow-black/40">
        <div className="flex items-center justify-between border-b border-[var(--surface-border)] px-5 pb-3 pt-[max(0.9rem,env(safe-area-inset-top))]">
          <div>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-200 lg:hidden dark:bg-white/15" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="text-xs text-[var(--text-muted)]">Quick links for the gym console</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[var(--surface-border)] p-2 text-[var(--text-muted)]"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
          <div className="grid gap-1">
            {links.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={() => {
                    haptic(10);
                    onClose?.();
                  }}
                  className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-medium text-[var(--text-primary)] transition active:bg-[var(--surface-hover)]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--text-primary)] dark:text-brand-400">
                    <Icon size={18} />
                  </span>
                  {link.label}
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
