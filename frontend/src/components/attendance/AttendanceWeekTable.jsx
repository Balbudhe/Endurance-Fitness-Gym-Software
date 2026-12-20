import { useState } from 'react';
import { MapPin } from 'lucide-react';
import AuthImage from '../common/AuthImage';
import Badge, { statusBadge } from '../common/Badge';
import ImageLightbox from '../common/ImageLightbox';
import LocationMapModal from './LocationMapModal';
import { cn } from '../../utils/format';

function EmptyDash() {
  return <span className="text-[13px] font-medium text-[var(--text-muted)]">—</span>;
}

function PunchCell({ time, photo, location, alt, onPhoto, onLocation }) {
  if (!time && !photo) return <EmptyDash />;

  return (
    <div className="flex min-w-[148px] items-center gap-2.5">
      {photo ? (
        <button
          type="button"
          onClick={() => onPhoto?.({ src: photo, alt })}
          className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[var(--surface-border)] bg-[var(--surface-muted)] p-0 transition hover:ring-2 hover:ring-brand-400/40"
          title="View photo"
        >
          <AuthImage src={photo} alt={alt} className="h-11 w-11" />
        </button>
      ) : (
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)] ring-1 ring-[var(--surface-border)]">
          N/A
        </div>
      )}
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
          {time || '—'}
        </p>
        {location?.lat != null ? (
          <button
            type="button"
            onClick={() => onLocation?.(location)}
            className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 dark:text-brand-300"
          >
            <MapPin size={11} />
            Map
          </button>
        ) : (
          <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">No GPS</p>
        )}
      </div>
    </div>
  );
}

function StatusBlock({ row }) {
  let badge = null;
  if (row.kind === 'upcoming') badge = <Badge tone="slate">Upcoming</Badge>;
  else if (row.kind === 'pending') badge = <Badge tone="amber">Not checked in</Badge>;
  else if (row.kind === 'none') badge = <Badge tone="slate">—</Badge>;
  else badge = statusBadge(row.status);

  const remark = row.remark;
  const absent = row.status === 'absent';

  return (
    <div className="min-w-[140px] max-w-[220px]">
      {badge}
      {remark ? (
        <p
          className={cn(
            'mt-1.5 text-[11px] font-medium leading-4',
            absent ? 'text-rose-600 dark:text-rose-300' : 'text-[var(--text-primary)]'
          )}
        >
          {remark}
        </p>
      ) : null}
    </div>
  );
}

function hoursLabel(row) {
  const r = row.record;
  if (!r) return '—';
  if (r.status === 'in_progress') return 'On shift';
  return r.workedLabel || r.workingHours || '—';
}

export default function AttendanceWeekTable({
  rows,
  labelFor,
  loading = false,
}) {
  const [lightbox, setLightbox] = useState(null);
  const [mapLocation, setMapLocation] = useState(null);

  return (
    <>
      {/* Mobile */}
      <div className={cn('space-y-2.5 p-3 sm:p-4 lg:hidden', loading && 'opacity-60')}>
        {rows.map((row) => {
          const r = row.record;
          return (
            <article
              key={row.ymd}
              className={cn(
                'rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-3.5 shadow-sm',
                row.isToday && 'border-brand-400/45 bg-brand-500/[0.06] ring-1 ring-brand-400/20',
                row.sunday && !row.isToday && 'opacity-90'
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                      {labelFor(row.ymd, { weekday: 'short', day: 'numeric', month: 'short' })}
                    </p>
                    {row.isToday ? (
                      <span className="rounded-md bg-brand-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Today
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">
                    {labelFor(row.ymd, { weekday: 'long' })}
                  </p>
                </div>
                <StatusBlock row={row} />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-[var(--surface-muted)] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Check in
                  </p>
                  <div className="mt-2">
                    <PunchCell
                      time={r?.checkInLabel}
                      photo={r?.checkInPhoto}
                      location={r?.checkInLocation}
                      alt="Check-in selfie"
                      onPhoto={setLightbox}
                      onLocation={setMapLocation}
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-muted)] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Check out
                  </p>
                  <div className="mt-2">
                    <PunchCell
                      time={r?.checkOutLabel}
                      photo={r?.checkOutPhoto}
                      location={r?.checkOutLocation}
                      alt="Check-out selfie"
                      onPhoto={setLightbox}
                      onLocation={setMapLocation}
                    />
                  </div>
                </div>
              </div>
              <p className="mt-2 text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                Hours: {hoursLabel(row)}
              </p>
            </article>
          );
        })}
      </div>

      {/* Desktop */}
      <div className="hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--surface-border)] bg-[var(--surface-muted)]">
                {['Date', 'Check in', 'Check out', 'Hours', 'Status'].map((label) => (
                  <th
                    key={label}
                    className="px-5 py-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={cn(loading && 'opacity-60')}>
              {rows.map((row) => {
                const r = row.record;
                return (
                  <tr
                    key={row.ymd}
                    className={cn(
                      'border-b border-[var(--surface-border)] last:border-b-0',
                      row.isToday
                        ? 'bg-brand-500/[0.07] shadow-[inset_3px_0_0_0_#d4af37]'
                        : row.sunday
                          ? 'bg-[var(--surface-muted)]/50'
                          : 'hover:bg-[var(--surface-hover)]'
                    )}
                  >
                    <td className="whitespace-nowrap px-5 py-4 align-middle">
                      <div className="flex items-center gap-2.5">
                        <div>
                          <p className="text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
                            {labelFor(row.ymd, { day: '2-digit', month: 'short', year: 'numeric' })}
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                            {labelFor(row.ymd, { weekday: 'long' })}
                          </p>
                        </div>
                        {row.isToday ? (
                          <span className="rounded-md bg-brand-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            Today
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-4 align-middle">
                      <PunchCell
                        time={r?.checkInLabel}
                        photo={r?.checkInPhoto}
                        location={r?.checkInLocation}
                        alt="Check-in selfie"
                        onPhoto={setLightbox}
                        onLocation={setMapLocation}
                      />
                    </td>
                    <td className="px-5 py-4 align-middle">
                      <PunchCell
                        time={r?.checkOutLabel}
                        photo={r?.checkOutPhoto}
                        location={r?.checkOutLocation}
                        alt="Check-out selfie"
                        onPhoto={setLightbox}
                        onLocation={setMapLocation}
                      />
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 align-middle">
                      <span className="text-[13px] font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
                        {hoursLabel(row)}
                      </span>
                    </td>
                    <td className="px-5 py-4 align-middle">
                      <StatusBlock row={row} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ImageLightbox
        open={!!lightbox}
        src={lightbox?.src}
        alt={lightbox?.alt}
        onClose={() => setLightbox(null)}
      />
      <LocationMapModal
        open={!!mapLocation}
        location={mapLocation}
        title="Attendance location"
        onClose={() => setMapLocation(null)}
      />
    </>
  );
}
