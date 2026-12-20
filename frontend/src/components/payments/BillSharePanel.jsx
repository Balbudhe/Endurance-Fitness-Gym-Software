import { useEffect, useState } from 'react';
import { Download, ExternalLink, Mail, MessageCircle, Share2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import EmailDeliveryNotice from '../common/EmailDeliveryNotice';
import { downloadMembershipBill, openWhatsAppChat, shareMembershipBill } from '../../utils/bill';

const reasonText = (reason, fallback) => {
  if (!reason) return fallback;
  if (reason === 'no_email') return 'Member has no email';
  if (reason === 'no_phone') return 'Member has no phone';
  if (reason === 'not_configured') return 'Email is not configured';
  if (reason === 'open_whatsapp') return 'Open WhatsApp to send the bill';
  return reason;
};

export default function BillSharePanel({ bill, onDone, onResend, doneLabel = 'Done', showEmailNotice = false }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [emailNoticeOpen, setEmailNoticeOpen] = useState(false);

  useEffect(() => {
    if (showEmailNotice && bill?.emailSent) setEmailNoticeOpen(true);
  }, [showEmailNotice, bill?.emailSent, bill?.billNumber]);

  if (!bill) return null;

  if (bill.error) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        Payment was saved, but the bill could not be created. {bill.error}
        {onDone ? (
          <button
            type="button"
            onClick={onDone}
            className="mt-3 block w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white"
          >
            {doneLabel}
          </button>
        ) : null}
      </div>
    );
  }

  const run = async (key, action) => {
    setBusy(key);
    try {
      await action();
    } catch (error) {
      toast.push(error.message || 'Could not open the bill', 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="rounded-2xl border border-[#d4af37]/35 bg-[#0c0c0c] p-4 text-white shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#d4af37]">Membership bill</p>
      <h3 className="mt-1 text-lg font-semibold">{bill.billNumber}</h3>
      <p className="mt-1 text-sm text-stone-300">
        {bill.memberName} · ₹{Number(bill.amount || 0).toLocaleString('en-IN')} ·{' '}
        {bill.method === 'online' ? 'Online' : 'Cash'}
        {bill.trainerName ? ` · Trainer ${bill.trainerName}` : ''}
      </p>

      <div className="mt-3 grid gap-2 text-sm text-stone-300">
        <p className="flex items-center gap-2">
          <Mail size={15} className="text-[#d4af37]" />
          {bill.emailSent ? `Emailed to ${bill.memberEmail}` : reasonText(bill.emailReason, 'Email not sent')}
        </p>
        <p className="flex items-center gap-2">
          <MessageCircle size={15} className="text-[#d4af37]" />
          {bill.whatsappSent
            ? 'WhatsApp bill sent'
            : reasonText(bill.whatsappReason, 'WhatsApp bill ready to send')}
        </p>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => run('download', () => downloadMembershipBill(bill))}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-3 py-2.5 text-sm font-semibold text-black"
        >
          <Download size={16} />
          {busy === 'download' ? 'Preparing…' : 'Download PDF'}
        </button>
        {bill.whatsappUrl ? (
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              run('whatsapp', async () => {
                openWhatsAppChat(bill.whatsappUrl);
                await downloadMembershipBill(bill);
                toast.push('WhatsApp opened. Attach the bill PDF, then tap Send.');
              })
            }
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white"
          >
            <ExternalLink size={16} />
            {busy === 'whatsapp' ? 'Opening…' : 'Send PDF on WhatsApp'}
          </button>
        ) : null}
        <button
          type="button"
          disabled={!!busy}
          onClick={() =>
            run('share', async () => {
              const shared = await shareMembershipBill(bill);
              if (!shared) toast.push('PDF downloaded. Attach it in WhatsApp if needed.');
            })
          }
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-medium text-white"
        >
          <Share2 size={16} />
          Share PDF
        </button>
        {onResend ? (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => run('resend', onResend)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-medium text-white"
          >
            {busy === 'resend' ? 'Sending…' : 'Send again'}
          </button>
        ) : null}
      </div>

      {onDone ? (
        <button
          type="button"
          onClick={onDone}
          className="mt-3 w-full rounded-xl bg-[#d4af37] py-2.5 text-sm font-semibold text-black hover:bg-[#e0c15a]"
        >
          {doneLabel}
        </button>
      ) : null}
      <EmailDeliveryNotice
        open={emailNoticeOpen}
        email={bill.memberEmail}
        onClose={() => setEmailNoticeOpen(false)}
      />
    </div>
  );
}
