import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, ChevronDown, Pencil, RefreshCw, Trash2, UserCheck, UserCog, UserX } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { canSendMembershipReminder } from '../../utils/membershipReminder';
import EmailDeliveryNotice from '../common/EmailDeliveryNotice';
import { cn } from '../../utils/format';

const MENU_WIDTH = 196;

export default function MemberRowActions({
  member,
  onChanged,
  onAssign,
  onEdit,
  onRenew,
  onDelete,
  className,
  compact = false,
}) {
  const toast = useToast();
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: MENU_WIDTH });
  const [sending, setSending] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [emailNoticeOpen, setEmailNoticeOpen] = useState(false);
  const [emailNoticeTo, setEmailNoticeTo] = useState('');
  const inactive = member?.status === 'inactive';
  const showReminder = canSendMembershipReminder(member);

  const placeMenu = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = compact
      ? Math.min(Math.max(rect.width, MENU_WIDTH), window.innerWidth - 16)
      : MENU_WIDTH;
    const menuHeight = menuRef.current?.getBoundingClientRect().height || 48 + (showReminder ? 40 : 0) + (onEdit ? 40 : 0) + (onRenew ? 40 : 0) + 80 + (onDelete ? 40 : 0);
    const mobile = window.matchMedia('(max-width: 1023px)').matches;
    const bottomInset = mobile ? 84 : 8;
    let left = compact ? rect.left : rect.right - width;
    if (left < 8) left = 8;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;

    const spaceBelow = window.innerHeight - bottomInset - rect.bottom - 6;
    const spaceAbove = rect.top - 8;
    let top = rect.bottom + 6;
    if (spaceBelow < menuHeight && spaceAbove >= Math.min(menuHeight, spaceBelow + 24)) {
      top = rect.top - menuHeight - 6;
    }
    if (top < 8) top = 8;
    if (top + menuHeight > window.innerHeight - bottomInset) {
      top = Math.max(8, window.innerHeight - bottomInset - menuHeight);
    }
    setCoords({ top, left, width });
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    placeMenu();
    return undefined;
  }, [open, compact, showReminder, onEdit, onRenew, onDelete]);

  useEffect(() => {
    if (!open) return undefined;
    placeMenu();

    const onPointer = (event) => {
      if (buttonRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onReposition = () => placeMenu();

    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, compact, showReminder, onEdit, onRenew, onDelete]);

  const closeThen = (action) => (event) => {
    event?.stopPropagation?.();
    setOpen(false);
    action?.(event);
  };

  const sendReminder = async (event) => {
    event?.stopPropagation?.();
    if (sending) return;
    setSending(true);
    try {
      const { data } = await api.post(`/members/${member._id}/send-reminder`);
      const result = data.result || {};
      const ok = result.emailSent || result.smsSent;
      toast.push(
        data.message ||
          (ok
            ? `Sent${result.emailSent ? ` email to ${result.emailTo || member.email}` : ''}${
                result.emailSent && result.smsSent ? ' and' : ''
              }${result.smsSent ? ` SMS to ${result.smsTo || member.phone}` : ''}`
            : 'Reminder processed'),
        ok ? 'success' : 'error'
      );
      if (result.emailSent) {
        setEmailNoticeTo(result.emailTo || member.email || '');
        setEmailNoticeOpen(true);
      }
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not send reminder', 'error');
    } finally {
      setSending(false);
      setOpen(false);
    }
  };

  const toggleStatus = async (event) => {
    event?.stopPropagation?.();
    if (toggling) return;
    const nextStatus = inactive ? 'active' : 'inactive';
    setToggling(true);
    try {
      await api.put(`/members/${member._id}`, { status: nextStatus });
      toast.push(
        nextStatus === 'inactive'
          ? 'Member set inactive. Reminders stopped.'
          : 'Member activated'
      );
      await onChanged?.();
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not update status', 'error');
    } finally {
      setToggling(false);
      setOpen(false);
    }
  };

  const itemClass =
    'flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-50';

  return (
    <div className={cn('inline-flex', compact && 'w-full', className)} onClick={(event) => event.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          if (!open) placeMenu();
          setOpen((current) => !current);
        }}
        className={cn(
          'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 text-[12px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]',
          compact && 'min-h-10 w-full'
        )}
      >
        Actions
        <ChevronDown size={14} className={cn('transition', open && 'rotate-180')} />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={`Actions for ${member?.name || 'member'}`}
              className="fixed z-[180] overflow-hidden rounded-xl border border-[var(--surface-border)] bg-[var(--surface-card)] py-1 shadow-lg"
              style={{ top: coords.top, left: coords.left, width: coords.width }}
            >
              {showReminder ? (
                <button type="button" role="menuitem" disabled={sending} onClick={sendReminder} className={itemClass}>
                  <Bell size={15} className="text-amber-600 dark:text-amber-300" />
                  {sending ? 'Sending…' : 'Remind'}
                </button>
              ) : null}
              {onEdit ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={closeThen(() => onEdit(member))}
                  className={itemClass}
                >
                  <Pencil size={15} />
                  Edit
                </button>
              ) : null}
              {onRenew ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={closeThen(() => onRenew(member))}
                  className={itemClass}
                >
                  <RefreshCw size={15} className="text-emerald-600 dark:text-emerald-300" />
                  Renew membership
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                onClick={closeThen(() => onAssign?.(member))}
                className={itemClass}
              >
                <UserCog size={15} className="text-brand-700 dark:text-brand-300" />
                Assign trainer
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={toggling}
                onClick={toggleStatus}
                className={itemClass}
              >
                {inactive ? <UserCheck size={15} className="text-emerald-600" /> : <UserX size={15} className="text-rose-600" />}
                {toggling ? 'Updating…' : inactive ? 'Activate' : 'Deactivate'}
              </button>
              {onDelete ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={closeThen(() => onDelete(member))}
                  className={cn(itemClass, 'text-red-600 dark:text-red-300')}
                >
                  <Trash2 size={15} />
                  Delete
                </button>
              ) : null}
            </div>,
            document.body
          )
        : null}
      <EmailDeliveryNotice
        open={emailNoticeOpen}
        email={emailNoticeTo}
        onClose={() => setEmailNoticeOpen(false)}
      />
    </div>
  );
}
