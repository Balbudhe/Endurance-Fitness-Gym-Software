import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Check, ChevronDown, Loader2, Mail, MessageCircle, Users } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useBranch } from '../../context/BranchContext';
import { useToast } from '../../context/ToastContext';
import Skeleton from '../../components/common/Skeleton';
import Modal from '../../components/common/Modal';
import EmailDeliveryNotice from '../../components/common/EmailDeliveryNotice';
import WhatsAppQueue from '../../components/alerts/WhatsAppQueue';
import { cn, formatDate, initials } from '../../utils/format';

const statusTone = (status, daysLeft) => {
  if (status === 'expired' || (daysLeft != null && daysLeft < 0)) return 'Expired';
  if (daysLeft != null && daysLeft <= 7) return 'Ending soon';
  return 'Active';
};

const CHANNELS = [
  {
    key: 'email',
    label: 'Only email',
    hint: 'Send the email template to selected members',
    icon: Mail,
  },
  {
    key: 'whatsapp',
    label: 'Only WhatsApp',
    hint: 'Open WhatsApp chats with the message ready',
    icon: MessageCircle,
  },
  {
    key: 'both',
    label: 'Email + WhatsApp',
    hint: 'Send email, then open WhatsApp for each member',
    icon: Bell,
  },
];

export default function SendAlert() {
  const { user } = useAuth();
  const { selectedBranch } = useBranch();
  const toast = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [audiences, setAudiences] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [members, setMembers] = useState([]);
  const [audienceKey, setAudienceKey] = useState('ending_soon');
  const [selectedIds, setSelectedIds] = useState([]);
  const [templateKey, setTemplateKey] = useState('renewal_reminder');
  const [customMessage, setCustomMessage] = useState('');
  const [channelPickerOpen, setChannelPickerOpen] = useState(false);
  const [whatsappQueue, setWhatsappQueue] = useState([]);
  const [whatsappAutoSent, setWhatsappAutoSent] = useState(0);
  const [showWhatsappStep, setShowWhatsappStep] = useState(false);
  const [emailNoticeOpen, setEmailNoticeOpen] = useState(false);
  const [pendingAlertFinish, setPendingAlertFinish] = useState(null);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [audienceCoords, setAudienceCoords] = useState({ top: 0, left: 0, width: 0 });
  const audienceRef = useRef(null);
  const audienceButtonRef = useRef(null);
  const audienceMenuRef = useRef(null);

  useEffect(() => {
    const loadMeta = async () => {
      setLoading(true);
      try {
        const [audRes, tplRes] = await Promise.all([
          api.get('/alerts/audiences'),
          api.get('/alerts/templates'),
        ]);
        setAudiences(audRes.data.items || []);
        const tpls = tplRes.data.items || [];
        setTemplates(tpls);
        if (tpls[0] && !tpls.find((t) => t.key === templateKey)) {
          setTemplateKey(tpls[0].key);
        }
      } catch (error) {
        toast.push(error.response?.data?.message || 'Could not load alert options', 'error');
      } finally {
        setLoading(false);
      }
    };
    loadMeta();
  }, [selectedBranch]);

  const updateAudienceCoords = () => {
    const rect = audienceButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setAudienceCoords({
      top: rect.bottom + 8,
      left: rect.left,
      width: rect.width,
    });
  };

  useLayoutEffect(() => {
    if (!audienceOpen) return undefined;
    updateAudienceCoords();
    const onReposition = () => updateAudienceCoords();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [audienceOpen]);

  useEffect(() => {
    if (!audienceOpen) return undefined;
    const onPointer = (event) => {
      const target = event.target;
      if (audienceRef.current?.contains(target) || audienceMenuRef.current?.contains(target)) return;
      setAudienceOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setAudienceOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [audienceOpen]);

  useEffect(() => {
    const loadMembers = async () => {
      try {
        const { data } = await api.get('/alerts/members', {
          params: { audience: audienceKey === 'all_pickable' ? 'all_pickable' : audienceKey },
        });
        const items = data.items || [];
        setMembers(items);
        if (audienceKey === 'all_pickable') {
          setSelectedIds([]);
        } else {
          setSelectedIds(items.map((m) => m._id || m.id));
        }
      } catch (error) {
        toast.push(error.response?.data?.message || 'Could not load members', 'error');
        setMembers([]);
        setSelectedIds([]);
      }
    };
    loadMembers();
  }, [audienceKey, selectedBranch]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.key === templateKey) || templates[0],
    [templates, templateKey]
  );

  const selectedAudience = useMemo(
    () => audiences.find((a) => a.key === audienceKey) || audiences[0],
    [audiences, audienceKey]
  );

  const audienceCountLabel = useMemo(() => {
    if (!selectedAudience) return '';
    if (selectedAudience.key === 'all_pickable') {
      return `${selectedIds.length} picked`;
    }
    const count = selectedAudience.count ?? 0;
    return `${count} member${count === 1 ? '' : 's'}`;
  }, [selectedAudience, selectedIds.length]);

  const fillTemplate = (templateText) => {
    const sample = members.find((m) => selectedIds.includes(m._id || m.id)) || members[0];
    const memberName = String(sample?.name || 'Member').trim() || 'Member';
    const firstName = memberName.split(/\s+/)[0] || 'Member';
    const gymName = user?.gymName || 'your gym';
    const expiry = formatDate(sample?.expiryDate);
    return String(templateText || '')
      .replace(/\{\{memberName\}\}/g, memberName)
      .replace(/\{\{fullName\}\}/g, memberName)
      .replace(/\{\{firstName\}\}/g, firstName)
      .replace(/\{\{gymName\}\}/g, gymName)
      .replace(/\{\{expiryDate\}\}/g, expiry)
      .replace(/\{\{customMessage\}\}/g, customMessage || '…');
  };

  const preview = useMemo(
    () => fillTemplate(selectedTemplate?.bodyPreview),
    [selectedTemplate, members, selectedIds, customMessage, user?.gymName]
  );

  const emailPreview = useMemo(
    () => fillTemplate(selectedTemplate?.emailPreview || selectedTemplate?.bodyPreview),
    [selectedTemplate, members, selectedIds, customMessage, user?.gymName]
  );

  const toggleMember = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    if (selectedIds.length === members.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(members.map((m) => m._id || m.id));
    }
  };

  const sentPath = user?.role === 'TRAINER' ? '/trainer/alerts/sent' : '/owner/alerts/sent';

  const finishWhatsapp = () => {
    setShowWhatsappStep(false);
    setWhatsappQueue([]);
    navigate(sentPath);
  };

  const selectedMembers = members.filter((m) => selectedIds.includes(m._id || m.id));
  const emailReadyCount = selectedMembers.filter((m) => m.email).length;
  const phoneReadyCount = selectedMembers.filter((m) => m.phone).length;

  const openChannelPicker = () => {
    if (!selectedIds.length) {
      toast.push('Select at least one member', 'error');
      return;
    }
    setChannelPickerOpen(true);
  };

  const handleSend = async (channel) => {
    if (!selectedIds.length) {
      toast.push('Select at least one member', 'error');
      return;
    }
    if ((channel === 'email' || channel === 'both') && !emailReadyCount) {
      toast.push('None of the selected members have an email address', 'error');
      return;
    }
    if ((channel === 'whatsapp' || channel === 'both') && !phoneReadyCount) {
      toast.push('None of the selected members have a phone number', 'error');
      return;
    }
    setSending(true);
    try {
      const { data } = await api.post('/alerts/send', {
        audienceKey,
        memberIds: selectedIds,
        templateKey,
        customMessage: customMessage || undefined,
        channel,
      });
      const queue = data.whatsappQueue || [];
      const autoSent = data.whatsappAutoSent || 0;
      const parts = [];
      if (channel !== 'whatsapp') {
        parts.push(`Email: ${data.emailDeliveredCount || 0} sent`);
      }
      if (channel !== 'email') {
        if (autoSent) parts.push(`WhatsApp auto ${autoSent}`);
        if (queue.length) parts.push(`${queue.length} WhatsApp chats ready`);
      }
      if (data.failedCount) parts.push(`${data.failedCount} failed`);
      toast.push(
        parts.join(' · ') || 'Alert processed',
        data.failedCount && !data.deliveredCount && !queue.length ? 'error' : 'success'
      );
      setChannelPickerOpen(false);
      const finish = () => {
        if (queue.length) {
          setWhatsappQueue(queue);
          setWhatsappAutoSent(autoSent);
          setShowWhatsappStep(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          navigate(sentPath);
        }
      };
      if (channel !== 'whatsapp' && Number(data.emailDeliveredCount || 0) > 0) {
        setPendingAlertFinish(() => finish);
        setEmailNoticeOpen(true);
      } else {
        finish();
      }
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not send alert', 'error');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl">
        <Skeleton rows={8} />
      </div>
    );
  }

  if (showWhatsappStep) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="mb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Alerts / WhatsApp
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Send on WhatsApp
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Open each chat — the message is already filled. Tap Send in WhatsApp.
          </p>
        </div>
        <WhatsAppQueue
          items={whatsappQueue}
          autoSentCount={whatsappAutoSent}
          onDone={finishWhatsapp}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
          Alerts / Send alert
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Send an alert
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Select members, then choose email, WhatsApp, or both when you send.
        </p>
      </div>

      <section className="rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/15 text-brand-600 dark:text-brand-400">
            <Users size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Who gets it</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Pick an audience, then refine the member list below.
            </p>
          </div>
        </div>

        <div className="relative mt-4" ref={audienceRef}>
          <button
            ref={audienceButtonRef}
            type="button"
            onClick={() => setAudienceOpen((open) => !open)}
            aria-haspopup="listbox"
            aria-expanded={audienceOpen}
            className={cn(
              'flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition',
              audienceOpen
                ? 'border-brand-500 bg-[var(--surface-elevated)] ring-2 ring-brand-500/20'
                : 'border-[var(--surface-border)] bg-[var(--surface-elevated)] hover:border-brand-400/40'
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Audience
              </span>
              <span className="mt-1 block truncate text-sm font-semibold text-[var(--text-primary)]">
                {selectedAudience?.label || 'Select audience'}
              </span>
              <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                {audienceCountLabel}
                {selectedAudience?.description ? ` · ${selectedAudience.description}` : ''}
              </span>
            </span>
            <ChevronDown
              size={18}
              className={cn(
                'shrink-0 text-[var(--text-muted)] transition',
                audienceOpen && 'rotate-180 text-brand-600 dark:text-brand-400'
              )}
            />
          </button>

          {audienceOpen && typeof document !== 'undefined'
            ? createPortal(
                <div
                  ref={audienceMenuRef}
                  className="fixed z-[210] origin-top overflow-hidden rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-xl"
                  style={{
                    top: audienceCoords.top,
                    left: audienceCoords.left,
                    width: audienceCoords.width,
                  }}
                  role="listbox"
                >
                  <div className="max-h-[min(18rem,calc(100dvh-8rem))] overflow-y-auto overscroll-contain p-1.5">
                    {audiences.map((a) => {
                      const active = audienceKey === a.key;
                      const countLabel =
                        a.key === 'all_pickable'
                          ? `${selectedIds.length} picked`
                          : `${a.count ?? 0} member${a.count === 1 ? '' : 's'}`;
                      return (
                        <button
                          key={a.key}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setAudienceKey(a.key);
                            setAudienceOpen(false);
                          }}
                          className={cn(
                            'flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition',
                            active
                              ? 'bg-brand-500/15 text-[var(--text-primary)]'
                              : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                          )}
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                              active
                                ? 'border-brand-500 bg-brand-500 text-white'
                                : 'border-[var(--surface-border)]'
                            )}
                          >
                            {active ? <Check size={12} strokeWidth={3} /> : null}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-semibold">{a.label}</span>
                              <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
                                {countLabel}
                              </span>
                            </span>
                            {a.description ? (
                              <span className="mt-0.5 block text-xs leading-relaxed text-[var(--text-muted)]">
                                {a.description}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>,
                document.body
              )
            : null}
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Members</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {selectedIds.length} of {members.length} selected
            </p>
          </div>
          {members.length ? (
            <button
              type="button"
              onClick={toggleAll}
              className="text-xs font-medium text-brand-600 hover:text-brand-500 dark:text-brand-400 dark:hover:text-brand-300"
            >
              {selectedIds.length === members.length ? 'Clear all' : 'Select all'}
            </button>
          ) : null}
        </div>

        {members.length ? (
          <ul className="mt-4 max-h-72 space-y-2 overflow-y-auto">
            {members.map((m) => {
              const id = m._id || m.id;
              const checked = selectedIds.includes(id);
              return (
                <li key={id}>
                  <label
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 transition',
                      checked
                        ? 'border-brand-400/40 bg-brand-500/5'
                        : 'border-[var(--surface-border)] bg-[var(--surface-elevated)] hover:border-brand-300/30'
                    )}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-[var(--surface-border)] bg-[var(--surface-elevated)] text-brand-500 focus:ring-brand-400/30"
                      checked={checked}
                      onChange={() => toggleMember(id)}
                    />
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#d4af37]/15 text-xs font-semibold text-brand-700 dark:text-brand-300">
                      {initials(m.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">{m.name}</p>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                        {m.phone || m.email || 'No contact'} · {statusTone(m.status, m.daysLeft)}
                      </p>
                    </div>
                    {checked ? <Check size={14} className="shrink-0 text-brand-500" /> : null}
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-6 text-center text-sm text-[var(--text-muted)]">No members in this audience.</p>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Template</h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Each member gets a personalised message with their name.
        </p>
        <label className="mt-3 block">
          <span className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
            Message template
          </span>
          <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
            {templates.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          Auto-fills: member name, gym name
          {templateKey === 'renewal_reminder' || templateKey === 'membership_expired'
            ? ', plan end date'
            : ''}
          {templateKey === 'gym_notice' || templateKey === 'festive_offer' ? ', and your custom note' : ''}
          .
        </p>

        {(templateKey === 'gym_notice' || templateKey === 'festive_offer') && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">Custom note</span>
            <textarea
              rows={3}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder={
                templateKey === 'festive_offer'
                  ? 'e.g. Flat 20% off on 3-month plans till Sunday 🎉'
                  : 'e.g. Gym closed on Holi — open as usual from Tuesday ✅'
              }
            />
          </label>
        )}

        <div className="mt-4 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-muted)] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              WhatsApp preview
            </p>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              Sample for{' '}
              <span className="font-medium text-[var(--text-primary)]">
                {(members.find((m) => selectedIds.includes(m._id || m.id)) || members[0])?.name ||
                  'Member'}
              </span>
            </p>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--text-primary)]">
            {preview}
          </p>
        </div>
        <div className="mt-3 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-muted)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Email preview
          </p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--text-primary)]">
            {emailPreview}
          </p>
        </div>
      </section>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          to={sentPath}
          className="text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          View sent alerts
        </Link>
        <button
          type="button"
          disabled={sending || !selectedIds.length}
          onClick={openChannelPicker}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-50"
        >
          {sending ? <Loader2 size={16} className="animate-spin" /> : <Bell size={16} />}
          Send alert ({selectedIds.length})
        </button>
      </div>

      <Modal
        open={channelPickerOpen}
        title="How do you want to send?"
        onClose={() => {
          if (!sending) setChannelPickerOpen(false);
        }}
      >
        <p className="text-sm text-[var(--text-muted)]">
          {selectedIds.length} member{selectedIds.length === 1 ? '' : 's'} selected · {emailReadyCount}{' '}
          with email · {phoneReadyCount} with phone
        </p>
        <div className="mt-4 grid gap-2">
          {CHANNELS.map((item) => {
            const Icon = item.icon;
            const disabled =
              sending ||
              ((item.key === 'email' || item.key === 'both') && !emailReadyCount) ||
              ((item.key === 'whatsapp' || item.key === 'both') && !phoneReadyCount);
            return (
              <button
                key={item.key}
                type="button"
                disabled={disabled}
                onClick={() => handleSend(item.key)}
                className="flex items-start gap-3 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3.5 py-3 text-left transition hover:border-brand-400/40 disabled:opacity-50"
              >
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/15 text-brand-600 dark:text-brand-400">
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <Icon size={18} />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[var(--text-primary)]">
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-[var(--text-muted)]">
                    {item.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Modal>
      <EmailDeliveryNotice
        open={emailNoticeOpen}
        onClose={() => {
          setEmailNoticeOpen(false);
          pendingAlertFinish?.();
          setPendingAlertFinish(null);
        }}
      />
    </div>
  );
}
