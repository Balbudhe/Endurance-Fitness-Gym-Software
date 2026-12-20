import Modal from '../common/Modal';
import AuthImage from '../common/AuthImage';
import { statusBadge } from '../common/Badge';
import { formatDate, initials } from '../../utils/format';

const display = (value) => {
  if (value === 0) return '0';
  const text = String(value ?? '').trim();
  return text || '—';
};

const genderLabel = (value) => {
  const gender = String(value || '').trim();
  if (!gender) return '—';
  return gender.charAt(0).toUpperCase() + gender.slice(1);
};

function Detail({ label, value }) {
  return (
    <div className="rounded-xl bg-[var(--surface-muted)] px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">{label}</p>
      <p className="mt-1 break-words text-sm font-medium text-[var(--text-primary)]">{display(value)}</p>
    </div>
  );
}

export default function MemberDetailsModal({ open, member, onClose, onPhoto }) {
  if (!member) return null;

  const status = member.status === 'inactive' ? 'inactive' : member.membershipStatus || member.status;
  const plan = member.membershipId?.membershipPlanId;

  return (
    <Modal open={open} title="Member details" onClose={onClose} wide>
      <div className="mb-4 flex items-start gap-3">
        {member.profilePhoto ? (
          <button
            type="button"
            onClick={() => onPhoto?.({ src: member.profilePhoto, alt: member.name || 'Member photo' })}
            className="overflow-hidden rounded-full"
          >
            <AuthImage src={member.profilePhoto} alt={member.name} className="h-14 w-14 rounded-full object-cover" />
          </button>
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white">
            {initials(member.name)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-base font-semibold text-[var(--text-primary)]">{member.name}</p>
            {statusBadge(status)}
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {member.memberCode || '—'} · {member.phone || 'No phone'}
          </p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Detail label="Email" value={member.email} />
        <Detail label="Branch" value={member.branchId?.name} />
        <Detail label="Membership" value={plan?.name} />
        <Detail label="Assigned trainer" value={member.assignedTrainerId?.name} />
        <Detail label="Added by" value={member.createdByTrainerId?.name || 'Owner'} />
        <Detail label="Joining date" value={formatDate(member.joiningDate)} />
        <Detail label="Expiry date" value={formatDate(member.expiryDate)} />
        {typeof member.daysExpired === 'number' && member.daysExpired > 0 ? (
          <Detail label="Days expired" value={member.daysExpired} />
        ) : (
          <Detail
            label="Days left"
            value={typeof member.daysUntilExpiry === 'number' ? member.daysUntilExpiry : '—'}
          />
        )}
        <Detail label="Date of birth" value={formatDate(member.dateOfBirth)} />
        <Detail label="Gender" value={genderLabel(member.gender)} />
        <Detail label="Emergency contact" value={member.emergencyContact} />
        <Detail label="Address" value={member.address} />
        <Detail label="Height" value={member.height} />
        <Detail label="Weight" value={member.weight} />
        <Detail label="Fitness goal" value={member.fitnessGoal} />
        <Detail label="Health issue" value={member.healthIssue} />
      </div>

      <div className="mt-2">
        <Detail label="Remarks" value={member.remarks} />
      </div>
    </Modal>
  );
}
