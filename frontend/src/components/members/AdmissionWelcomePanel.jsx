import { useEffect, useState } from 'react';
import { Download, ExternalLink, Mail, MessageCircle, Share2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import EmailDeliveryNotice from '../common/EmailDeliveryNotice';
import { downloadMembershipBill, openWhatsAppChat, shareMembershipBill } from '../../utils/bill';

const reasonText = (reason, fallback) => {
  if (!reason) return fallback;
  if (reason === 'no_email') return 'Member has no email';
  if (reason === 'no_phone') return 'Member has no phone number';
  if (reason === 'not_configured') return 'Email is not configured';
  if (reason === 'open_whatsapp') return 'Attach the bill PDF in WhatsApp, then tap Send';
  return reason;
};

export default function AdmissionWelcomePanel({ welcome, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [emailNoticeOpen, setEmailNoticeOpen] = useState(false);
  const bill = welcome?.bill;
  const shareBill = bill
    ? { ...bill, whatsappMessage: welcome.whatsappMessage || bill.whatsappMessage }
    : null;

  useEffect(() => {
    if (welcome?.emailSent) setEmailNoticeOpen(true);
  }, [welcome?.emailSent]);

  useEffect(() => {
    if (!bill?.billNumber) return undefined;
    let cancelled = false;
    downloadMembershipBill(bill).catch(() => {
      if (!cancelled) toast.push('Bill PDF is ready. Use Download bill PDF if it did not save.', 'error');
    });
    return () => {
      cancelled = true;
    };
  }, [bill, toast]);

  if (!welcome) return null;

  const sendWhatsAppWithPdf = async () => {
    openWhatsAppChat(welcome.whatsappUrl);
    if (!shareBill) return;
    setBusy('whatsapp');
    try {
      await downloadMembershipBill(shareBill);
      toast.push('WhatsApp opened. Attach the bill PDF, then tap Send.');
    } catch (error) {
      toast.push(error.message || 'WhatsApp opened, but the bill PDF could not be downloaded', 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="rounded-2xl border border-[#d4af37]/35 bg-[#0c0c0c] p-5 text-white shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#d4af37]">New member welcome</p>
      <h2 className="mt-1 text-xl font-semibold">Welcome message for {welcome.memberName}</h2>
      <p className="mt-2 text-sm leading-6 text-stone-300">
        {welcome.emailSent
          ? `Welcome email sent${bill?.billNumber ? ` with bill ${bill.billNumber} attached` : ''}.`
          : 'Welcome email could not be sent.'}{' '}
        {bill?.billNumber
          ? 'The bill PDF is downloaded so it can be attached on WhatsApp.'
          : 'The membership bill could not be created for this admission.'}
      </p>

      {welcome.error ? (
        <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-100">{welcome.error}</p>
      ) : null}

      <div className="mt-4 grid gap-2 text-sm text-stone-300">
        <p className="flex items-center gap-2">
          <Mail size={15} className="text-[#d4af37]" />
          {welcome.emailSent
            ? `Welcome email sent to ${welcome.memberEmail}${bill?.billNumber ? ' with bill PDF attached' : ''}`
            : reasonText(welcome.emailReason, 'Welcome email not sent')}
        </p>
        <p className="flex items-center gap-2">
          <MessageCircle size={15} className="text-[#d4af37]" />
          {welcome.whatsappSent
            ? 'Welcome WhatsApp sent with the bill PDF'
            : reasonText(welcome.whatsappReason, 'WhatsApp message ready')}
        </p>
      </div>

      {welcome.whatsappMessage ? (
        <pre className="mt-4 max-h-48 overflow-x-hidden overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-white/5 p-3 text-sm leading-6 text-stone-200">
          {welcome.whatsappMessage}
        </pre>
      ) : null}

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {bill ? (
          <button
            type="button"
            disabled={!!busy}
            onClick={async () => {
              setBusy('download');
              try {
                await downloadMembershipBill(bill);
              } catch (error) {
                toast.push(error.message || 'Could not download the bill', 'error');
              } finally {
                setBusy('');
              }
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-3 py-2.5 text-sm font-semibold text-black"
          >
            <Download size={16} />
            {busy === 'download' ? 'Preparing…' : 'Download bill PDF'}
          </button>
        ) : null}
        {welcome.whatsappUrl || bill ? (
          <button
            type="button"
            disabled={!!busy}
            onClick={sendWhatsAppWithPdf}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white"
          >
            <ExternalLink size={16} />
            {busy === 'whatsapp' ? 'Preparing PDF…' : 'Send PDF on WhatsApp'}
          </button>
        ) : null}
        {bill ? (
          <button
            type="button"
            disabled={!!busy}
            onClick={async () => {
              setBusy('share');
              try {
                const shared = await shareMembershipBill(shareBill);
                if (!shared) toast.push('Bill PDF downloaded. Attach it in WhatsApp.');
              } catch (error) {
                toast.push(error.message || 'Could not share the bill PDF', 'error');
              } finally {
                setBusy('');
              }
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-sm font-medium text-white sm:col-span-2"
          >
            <Share2 size={16} />
            {busy === 'share' ? 'Preparing…' : 'Share bill PDF'}
          </button>
        ) : null}
      </div>

      <p className="mt-3 text-xs leading-5 text-stone-400">
        {bill
          ? 'Send PDF on WhatsApp opens the member chat with the welcome message and downloads the bill PDF so you can attach it and tap Send.'
          : 'WhatsApp opens with the welcome message ready. Tap Send there.'}
      </p>

      <button
        type="button"
        onClick={onDone}
        className="mt-4 w-full rounded-xl bg-[#d4af37] py-2.5 text-sm font-semibold text-black hover:bg-[#e0c15a]"
      >
        Back to members
      </button>
      <EmailDeliveryNotice
        open={emailNoticeOpen}
        email={welcome.memberEmail}
        onClose={() => setEmailNoticeOpen(false)}
      />
    </div>
  );
}
