import { resolveApiUrl } from '../config/apiBase';
import api from '../services/api';

export const downloadMembershipBill = async (bill) => {
  if (!bill?.billUrl && !bill?.paymentId) {
    throw new Error('Bill is not ready yet');
  }

  const response = bill.paymentId
    ? await api.get(`/payments/${bill.paymentId}/bill`, { responseType: 'blob' }).catch(async () => {
        const fallback = await fetch(resolveApiUrl(bill.billUrl));
        if (!fallback.ok) throw new Error('Could not download bill');
        return { data: await fallback.blob() };
      })
    : await fetch(resolveApiUrl(bill.billUrl)).then(async (res) => {
        if (!res.ok) throw new Error('Could not download bill');
        return { data: await res.blob() };
      });

  const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${bill.billNumber || 'membership-bill'}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return blob;
};

export const openMembershipBill = (bill) => {
  if (bill?.billUrl) {
    window.open(resolveApiUrl(bill.billUrl), '_blank', 'noopener,noreferrer');
    return;
  }
  return downloadMembershipBill(bill);
};

export const openWhatsAppChat = (whatsappUrl) => {
  if (!whatsappUrl) return false;
  const opened = window.open(whatsappUrl, '_blank');
  if (!opened) window.location.assign(whatsappUrl);
  return true;
};

export const shareMembershipBill = async (bill) => {
  const blob = await downloadMembershipBill(bill);
  const file = new File([blob], `${bill.billNumber || 'membership-bill'}.pdf`, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({
      files: [file],
      title: bill.billNumber || 'Membership bill',
      text: bill.whatsappMessage || 'Membership payment bill',
    });
    return true;
  }
  return false;
};
