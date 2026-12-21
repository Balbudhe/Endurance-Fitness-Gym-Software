import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/format';

export default function Spinner({ size = 20, label, className }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('flex items-center justify-center gap-2 text-[var(--text-muted)]', className)}
    >
      <Loader2 size={size} className="animate-spin" aria-hidden="true" />
      {label ? <span className="text-sm">{label}</span> : <span className="sr-only">Loading</span>}
    </div>
  );
}
