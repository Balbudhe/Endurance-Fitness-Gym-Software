import { Mail } from 'lucide-react';
import Modal from './Modal';

export default function EmailDeliveryNotice({ open, email, onClose }) {
  return (
    <Modal open={open} title="Email sent" onClose={onClose}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
          <Mail size={18} />
        </div>
        <p className="min-w-0 text-sm leading-6 text-[var(--text-primary)]">
          {email ? `Mail sent to ${email}. ` : 'Mail sent. '}
          Ask the member to check Inbox and Spam. If it is in Spam, ask them to tap Not spam.
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="mt-5 min-h-11 w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600"
      >
        OK
      </button>
    </Modal>
  );
}
