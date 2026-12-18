import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import api from '../../services/api';
import { formatDateTime } from '../../utils/format';

export default function OwnerNotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/alerts/notifications', { params: { limit: 15 } });
      setItems(data.items || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      /* keep last known */
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 45000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const openPanel = async () => {
    setOpen((value) => !value);
    if (!open) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/alerts/notifications/read-all');
      setItems((prev) => prev.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      setUnreadCount(0);
    } catch {
      /* ignore */
    }
  };

  const markOneRead = async (id) => {
    try {
      await api.patch(`/alerts/notifications/${id}/read`);
      setItems((prev) =>
        prev.map((item) =>
          item._id === id || item.id === id
            ? { ...item, readAt: item.readAt || new Date().toISOString() }
            : item
        )
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={openPanel}
        className="relative rounded-xl border border-[var(--surface-border)] p-2 text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
        aria-label="Notifications"
        title="Notifications"
      >
        <Bell size={16} />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-xl">
          <div className="flex items-center justify-between border-b border-[var(--surface-border)] px-3 py-2.5">
            <p className="text-sm font-semibold text-[var(--text-primary)]">Alerts</p>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
              >
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {loading && !items.length ? (
              <p className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">Loading…</p>
            ) : !items.length ? (
              <p className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">No alerts yet</p>
            ) : (
              items.map((item) => {
                const id = item._id || item.id;
                const unread = !item.readAt;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => unread && markOneRead(id)}
                    className={`block w-full border-b border-[var(--surface-border)] px-3 py-3 text-left transition last:border-0 hover:bg-[var(--surface-hover)] ${
                      unread ? 'bg-brand-500/5' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-[var(--text-primary)]">{item.title}</p>
                      {unread ? <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-600" /> : null}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{item.message}</p>
                    <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                      {formatDateTime(item.createdAt)}
                      {item.branchId?.name ? ` · ${item.branchId.name}` : ''}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
