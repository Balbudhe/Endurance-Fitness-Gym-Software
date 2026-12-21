import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Modal from '../common/Modal';
import FormField from '../forms/FormField';
import Spinner from '../common/Spinner';
import { statusBadge } from '../common/Badge';
import { formatDate } from '../../utils/format';
import {
  addDaysIso,
  addPlanDuration,
  todayIsoLocal,
  validateExpiryDate,
  validateStartDate,
} from '../../utils/dates';

const toDateInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
};

export default function RenewMembershipModal({ open, member, onClose, onRenewed }) {
  const { user } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [plans, setPlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm();
  const paymentsEnabled = Boolean(user?.paymentsEnabled);

  useEffect(() => {
    if (!open) return;
    setPlansLoading(true);
    api
      .get('/membership-plans')
      .then(({ data }) => setPlans(data.items || []))
      .catch(() => setPlans([]))
      .finally(() => setPlansLoading(false));
  }, [open]);

  const lastAutoExpiry = useRef(null);

  useEffect(() => {
    if (!open || !member) return;
    lastAutoExpiry.current = null;
    const expiryIso = toDateInput(member.expiryDate);
    const today = todayIsoLocal();
    const start =
      expiryIso && expiryIso > today ? addDaysIso(expiryIso, 1) || today : today;
    reset({
      membershipPlanId: member.membershipId?.membershipPlanId?._id || '',
      startDate: start,
      expiryDate: '',
      paymentMethod: '',
      paymentAmount: '',
      paymentReference: '',
    });
  }, [open, member, reset]);

  const membershipPlanId = watch('membershipPlanId');
  const startDate = watch('startDate');
  const expiryDateValue = watch('expiryDate');
  const activePlans = plans.filter((p) => p.status === 'active');
  const selectedPlan = activePlans.find((p) => p._id === membershipPlanId);

  useEffect(() => {
    if (selectedPlan && paymentsEnabled) {
      setValue('paymentAmount', selectedPlan.price);
    }
  }, [selectedPlan, paymentsEnabled, setValue]);

  useEffect(() => {
    const computed = selectedPlan ? addPlanDuration(startDate, selectedPlan) : null;
    if (!computed) return;
    const current = expiryDateValue || '';
    if (current !== computed && (!current || current === lastAutoExpiry.current)) {
      lastAutoExpiry.current = computed;
      setValue('expiryDate', computed);
    }
  }, [selectedPlan, startDate, expiryDateValue, setValue]);

  const onSubmit = async (values) => {
    if (!member?._id) return;
    setSaving(true);
    try {
      const payload = {
        memberId: member._id,
        membershipPlanId: values.membershipPlanId,
        startDate: values.startDate,
      };
      if (values.expiryDate) payload.expiryDate = values.expiryDate;
      if (paymentsEnabled) {
        payload.paymentMethod = values.paymentMethod;
        if (values.paymentAmount) payload.paymentAmount = values.paymentAmount;
        if (values.paymentReference) payload.paymentReference = values.paymentReference;
      }
      const { data } = await api.post('/memberships', payload);
      toast.push(
        data?.bill ? 'Membership renewed and bill issued' : 'Membership renewed',
        'success'
      );
      onRenewed?.(data.item);
      onClose?.();
    } catch (error) {
      toast.push(error.response?.data?.message || 'Could not renew membership', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!member) return null;

  return (
    <Modal open={open} title="Renew membership" onClose={onClose}>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <span className="font-medium text-slate-900">{member.name}</span>
        <span>·</span>
        <span>{member.memberCode || member.branchId?.name || 'Member'}</span>
        <span>·</span>
        {statusBadge(member.status === 'inactive' ? 'inactive' : member.membershipStatus || member.status)}
        <span className="text-slate-400">
          Current plan {member.membershipId?.membershipPlanId?.name || '—'}
        </span>
        <span className="text-slate-400">Expiry {formatDate(member.expiryDate)}</span>
        {expiryDateValue ? (
          <span className="font-medium text-brand-700">New expiry {formatDate(expiryDateValue)}</span>
        ) : null}
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="New plan" required error={errors.membershipPlanId?.message}>
            {plansLoading ? (
              <Spinner size={16} label="Loading plans..." className="py-2.5" />
            ) : (
              <select
                {...register('membershipPlanId', { required: 'Select a membership plan' })}
              >
                <option value="">Select plan</option>
                {activePlans.map((plan) => (
                  <option key={plan._id} value={plan._id}>
                    {plan.name} · {plan.durationValue} {plan.durationUnit} · ₹{plan.price}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label="Start date" required error={errors.startDate?.message}>
            <input
              type="date"
              {...register('startDate', { validate: validateStartDate })}
            />
          </FormField>
          <FormField label="Expiry (auto from plan)" error={errors.expiryDate?.message}>
            <input
              type="date"
              min={startDate || undefined}
              {...register('expiryDate', {
                validate: (value, values) => validateExpiryDate(value, values.startDate),
              })}
            />
          </FormField>
          {paymentsEnabled ? (
            <>
              <FormField label="Payment method" required error={errors.paymentMethod?.message}>
                <select
                  {...register('paymentMethod', {
                    required: paymentsEnabled ? 'Select cash or online' : false,
                  })}
                >
                  <option value="">Select payment</option>
                  <option value="cash">Cash</option>
                  <option value="online">Online</option>
                </select>
              </FormField>
              <FormField label="Amount (₹)">
                <input type="number" min="0" step="1" inputMode="numeric" {...register('paymentAmount')} />
              </FormField>
              <div className="sm:col-span-2">
                <FormField label="Online reference / UPI (optional)">
                  <input placeholder="UPI txn ID or last 4 of card" {...register('paymentReference')} />
                </FormField>
              </div>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-[1.4] rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                Renewing...
              </>
            ) : (
              'Renew membership'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
