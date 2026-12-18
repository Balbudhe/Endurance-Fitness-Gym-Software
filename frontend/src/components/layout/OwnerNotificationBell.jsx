import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell } from 'lucide-react';
import api from '../../services/api';
import { formatDateTime } from '../../utils/format';

export default function OwnerNotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [coords, setCoords] = useState({ top: 0, right: 0 });
  const buttonRef = useRef(null);
  const panelRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/alerts/notifications', { params: { limit: 15 } });
      setItems(data.items || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      /* keep last known */
    }
  }, []);

  const updateCoords = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setCoords({
      top: rect.bottom + 8,
      right: Math.max(8, window.innerWidth - rect.right),
    });
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 45000);
    return () => clearInterval(timer);
  }, [load]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    updateCoords();
    const onReposition = () => updateCoords();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updateCoords]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      const target = event.target;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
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
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={openPanel}
        className="relative rounded-xl border border-[var(--surface-border)] p-2 text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
        aria-label="Notifications"
        title="Notifications"
        aria-expanded={open}
      >
        <Bell size={16} />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              className="fixed z-[210] w-[min(22rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-xl"
              style={{ top: coords.top, right: coords.right }}
            >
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
              <div className="max-h-[min(20rem,calc(100dvh-6rem))] overflow-y-auto overscroll-contain">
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
            </div>,
            document.body
          )
        : null}
    </>
  );
}
