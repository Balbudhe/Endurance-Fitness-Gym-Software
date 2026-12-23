import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useTrainerShift } from '../../context/TrainerShiftContext';
import CameraCapture from '../../components/attendance/CameraCapture';
import AttendanceWeekTable from '../../components/attendance/AttendanceWeekTable';
import Skeleton from '../../components/common/Skeleton';
import { statusBadge } from '../../components/common/Badge';
import { cn } from '../../utils/format';
import { dateToHhmm, formatBatchRange, formatTime12 } from '../../utils/batches';
import { getPrecisePosition, distanceMetersBetween } from '../../utils/geolocation';
import { haptic } from '../../utils/haptics';

const IST = 'Asia/Kolkata';

const isPresent = (status) => status === 'present' || status === 'late';

const ymdIst = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(date));

const addDaysYmd = (ymd, days) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const weekdayOf = (ymd) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
const mondayOf = (ymd) => addDaysYmd(ymd, -((weekdayOf(ymd) + 6) % 7));

const firstWeekOfMonth = (monthKey) => {
  const first = `${monthKey}-01`;
  const thursday = addDaysYmd(first, (4 - weekdayOf(first) + 7) % 7);
  return addDaysYmd(thursday, -3);
};

const shiftMonth = (monthKey, delta) => {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};

const weekMeta = (weekStart) => {
  const thursday = addDaysYmd(weekStart, 3);
  return { monthKey: thursday.slice(0, 7), number: Math.ceil(Number(thursday.slice(8)) / 7) };
};

const labelFor = (ymd, options) =>
  new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString('en-GB', { timeZone: IST, ...options });

const monthLabel = (monthKey) => labelFor(`${monthKey}-01`, { month: 'long', year: 'numeric' });

const formatDuration = (totalMinutes) => {
  const minutes = Math.max(0, Math.floor(totalMinutes || 0));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
};

const formatClock = (totalSeconds) => {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
};

const nextBatchToday = (batches = []) => {
  const now = dateToHhmm();
  return (
    [...(batches || [])]
      .filter((b) => b.startTime > now)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0] || null
  );
};

const requiredForBatch = (batch) => {
  if (!batch?.startTime || !batch?.endTime) return 0;
  const [sh, sm] = batch.startTime.split(':').map(Number);
  const [eh, em] = batch.endTime.split(':').map(Number);
  return Math.max(0, eh * 60 + em - (sh * 60 + sm) - 60);
};

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function LiveClock() {
  const now = useNow();
  return (
    <span className="tabular-nums">
      {new Date(now).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: IST,
      })}
    </span>
  );
}

function useShiftProgress(checkInTime, requiredMinutes) {
  const now = useNow();
  if (!checkInTime) {
    return { elapsedSeconds: 0, percent: 0, complete: false, remainingLabel: null };
  }
  const elapsedSeconds = (now - new Date(checkInTime).getTime()) / 1000;
  const requiredSeconds = (requiredMinutes || 0) * 60;
  const percent = requiredSeconds ? Math.min(100, (elapsedSeconds / requiredSeconds) * 100) : 100;
  const complete = !requiredSeconds || elapsedSeconds >= requiredSeconds;
  return {
    elapsedSeconds,
    percent,
    complete,
    remainingLabel: complete
      ? 'Hours done — check out when ready'
      : `${formatDuration((requiredSeconds - elapsedSeconds) / 60)} left`,
  };
}

function PunchDial({
  mode,
  checkInTime,
  checkOutTime,
  checkInAt,
  requiredMinutes,
  hint,
  note,
  onAction,
}) {
  // mode: 'check-in' | 'check-out' | 'done' | 'locked'
  const ready = mode === 'check-in' || mode === 'check-out';
  const onShift = mode === 'check-out';
  const { elapsedSeconds, percent, complete, remainingLabel } = useShiftProgress(
    onShift ? checkInAt : null,
    requiredMinutes
  );

  const ring = 112;
  const stroke = 7;
  const r = (ring - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (percent / 100) * c;

  const dialLabel =
    mode === 'check-in' ? 'Check in' : mode === 'check-out' ? 'Check out' : mode === 'done' ? 'Done' : 'Locked';

  return (
    <div className="mx-auto mt-5 w-full max-w-[17rem]">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="min-w-0 text-left">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">In</p>
          <p
            className={cn(
              'mt-0.5 text-sm font-semibold tabular-nums',
              checkInTime ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            )}
          >
            {checkInTime || '--:--'}
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Out</p>
          <p
            className={cn(
              'mt-0.5 text-sm font-semibold tabular-nums',
              checkOutTime ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            )}
          >
            {checkOutTime || '--:--'}
          </p>
        </div>
      </div>

      <div className="relative mx-auto mt-3 flex h-[7.25rem] w-[7.25rem] items-center justify-center">
        <svg
          width={ring}
          height={ring}
          viewBox={`0 0 ${ring} ${ring}`}
          className="absolute inset-0 -rotate-90"
          aria-hidden
        >
          <circle
            cx={ring / 2}
            cy={ring / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-[var(--surface-muted)]"
          />
          {onShift || mode === 'done' ? (
            <circle
              cx={ring / 2}
              cy={ring / 2}
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={mode === 'done' ? 0 : offset}
              className={cn(
                'transition-[stroke-dashoffset] duration-700',
                mode === 'done' || complete
                  ? 'text-emerald-500'
                  : 'text-amber-500'
              )}
            />
          ) : null}
        </svg>

        {ready ? (
          <button
            type="button"
            onClick={onAction}
            className={cn(
              'relative z-[1] flex h-[5.35rem] w-[5.35rem] flex-col items-center justify-center rounded-full text-white shadow-lg transition active:scale-[0.97]',
              mode === 'check-in'
                ? 'bg-slate-900 shadow-slate-900/25 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:shadow-white/10 dark:hover:bg-white/90'
                : 'bg-emerald-600 shadow-emerald-600/30 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400'
            )}
          >
            <Camera size={18} className="mb-1 opacity-90" />
            <span className="text-[13px] font-semibold leading-none">{dialLabel}</span>
          </button>
        ) : (
          <div
            className={cn(
              'relative z-[1] flex h-[5.35rem] w-[5.35rem] flex-col items-center justify-center rounded-full border',
              mode === 'done'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-[var(--surface-border)] bg-[var(--surface-muted)] text-[var(--text-muted)]'
            )}
          >
            {mode === 'done' ? <CheckCircle2 size={22} className="mb-1" /> : <Lock size={18} className="mb-1" />}
            <span className="text-[13px] font-semibold leading-none">{dialLabel}</span>
          </div>
        )}
      </div>

      {onShift ? (
        <div className="mt-3 text-center">
          <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">
            {formatClock(elapsedSeconds)}
            {requiredMinutes ? (
              <span className="font-normal text-[var(--text-muted)]"> / {formatDuration(requiredMinutes)}</span>
            ) : null}
          </p>
          <p
            className={cn(
              'mt-0.5 text-xs',
              complete ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'
            )}
          >
            {remainingLabel}
          </p>
        </div>
      ) : note || hint ? (
        <p className="mt-3 line-clamp-2 text-center text-xs text-[var(--text-muted)]">{note || hint}</p>
      ) : null}

      {ready ? (
        <p className="mt-2 flex items-center justify-center gap-1 text-[11px] text-[var(--text-muted)]">
          <Navigation size={11} />
          Selfie + GPS at branch
        </p>
      ) : null}
    </div>
  );
}

const remarkFor = (record) => {
  if (record.status === 'holiday') return 'Sunday';
  if (record.status === 'in_progress') {
    return record.requiredLabel ? `On shift · needs ${record.requiredLabel}` : 'On shift';
  }
  if (record.status === 'absent') {
    if (record.absentReason === 'short_hours') {
      return record.workedLabel && record.requiredLabel
        ? `Left early · ${record.workedLabel} of ${record.requiredLabel}`
        : 'Left before required hours';
    }
    if (record.absentReason === 'no_check_out') return 'No check-out';
    return 'No check-in';
  }
  if (record.lateCheckIn || record.status === 'late') return 'Late check-in';
  return null;
};

export default function TrainerAttendancePage() {
  const { user } = useAuth();
  const toast = useToast();
  const shift = useTrainerShift();
  const todayYmd = ymdIst();
  const currentWeekStart = mondayOf(todayYmd);

  const [loading, setLoading] = useState(true);
  const [todayData, setTodayData] = useState(null);
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [weekRecords, setWeekRecords] = useState([]);
  const [weekLoading, setWeekLoading] = useState(false);
  const [camera, setCamera] = useState(null);
  const [locationState, setLocationState] = useState({ status: 'idle' });

  const today = todayData?.item || null;
  const batches = todayData?.batches || [];
  const windowInfo = todayData?.attendanceWindow || null;

  const loadToday = useCallback(async () => {
    try {
      const { data } = await api.get('/trainer-attendance/today');
      setTodayData(data);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWeek = useCallback(async () => {
    if (!user?.trainerId) return;
    setWeekLoading(true);
    try {
      const { data } = await api.get('/trainer-attendance', {
        params: { trainerId: user.trainerId, from: weekStart, to: addDaysYmd(weekStart, 6), limit: 10 },
      });
      setWeekRecords(data.items || []);
    } finally {
      setWeekLoading(false);
    }
  }, [user?.trainerId, weekStart]);

  useEffect(() => {
    if (!user?.trainerId) return undefined;
    loadToday();
    const timer = setInterval(loadToday, 30000);
    return () => clearInterval(timer);
  }, [user?.trainerId, loadToday]);

  useEffect(() => {
    loadWeek();
  }, [loadWeek]);

  useEffect(() => {
    const onRefresh = () => {
      loadToday();
      loadWeek();
    };
    window.addEventListener('app:refresh', onRefresh);
    return () => window.removeEventListener('app:refresh', onRefresh);
  }, [loadToday, loadWeek]);

  const refreshAll = async () => {
    await Promise.all([loadToday(), loadWeek()]);
  };

  const detectLocation = async () => {
    setLocationState({ status: 'loading' });
    try {
      const position = await getPrecisePosition();
      setLocationState({ status: 'ready', ...position });
      return position;
    } catch (error) {
      setLocationState({ status: 'error', message: error.message });
      throw error;
    }
  };

  const openCamera = (type) => {
    if (type === 'in' && !windowInfo?.canCheckIn) {
      toast.push(
        windowInfo?.allowedHoursLabel
          ? `Check-in is only allowed during ${windowInfo.allowedHoursLabel}`
          : 'Check-in is only allowed during your assigned batch time',
        'error'
      );
      return;
    }
    if (type === 'out' && !today?.checkInTime) {
      toast.push('Check in first', 'error');
      return;
    }
    if (type === 'out' && today?.checkOutTime) {
      toast.push('Already checked out today', 'error');
      return;
    }
    haptic(10);
    setLocationState({ status: 'loading' });
    setCamera(type);
    detectLocation().catch(() => {});
  };

  const branchLocation = todayData?.branchLocation || null;
  const geofenceMeters = todayData?.geofenceMeters || 200;

  const gpsAllowanceFor = (position) =>
    geofenceMeters +
    Math.min(250, (Number(position?.accuracy) || 0) + (Number(branchLocation?.accuracy) || 0));

  const submit = async (blob) => {
    // Always take a fresh precise fix right before saving: the fix captured when the
    // camera opened can be coarse or minutes old, which fails the branch geofence
    // even when the trainer is standing inside it.
    let position = null;
    try {
      position = await detectLocation();
    } catch (error) {
      toast.push(error.message || 'Could not get GPS location', 'error');
      throw error;
    }

    const distance = branchLocation ? distanceMetersBetween(position, branchLocation) : null;
    const allowance = gpsAllowanceFor(position);
    if (distance != null && distance > allowance) {
      toast.push(
        `GPS reads about ${Math.round(distance)} m away (±${Math.round(
          position.accuracy || 0
        )} m). Refreshing location — keep the phone still.`,
        'error'
      );
      try {
        position = await detectLocation();
      } catch {
        /* keep the first fix and let the server decide */
      }
    }

    const form = new FormData();
    form.append('photo', blob, 'capture.jpg');
    form.append('latitude', String(position.lat));
    form.append('longitude', String(position.lng));
    if (position.accuracy != null) form.append('accuracy', String(position.accuracy));
    try {
      if (camera === 'in') await api.post('/trainer-attendance/check-in', form);
      else await api.post('/trainer-attendance/check-out', form);
      toast.push(camera === 'in' ? 'Checked in' : 'Checked out');
      setLocationState({ status: 'idle' });
      setWeekStart(currentWeekStart);
      await refreshAll();
      await shift?.refresh?.();
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Attendance failed';
      toast.push(message, 'error');
      throw new Error(message);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl">
        <Skeleton rows={8} />
      </div>
    );
  }

  const checkedIn = !!today?.checkInTime;
  const checkedOut = !!today?.checkOutTime;
  const onShift = checkedIn && !checkedOut;
  const requiredMinutes = today?.requiredMinutes ?? windowInfo?.requiredMinutes ?? null;
  const upcoming = nextBatchToday(batches);

  let title;
  let message;
  if (checkedOut) {
    title = isPresent(today.status) ? 'You are marked present today' : 'Today is marked absent';
    message =
      today.workedLabel && today.requiredLabel
        ? `You worked ${today.workedLabel} of the ${today.requiredLabel} required.`
        : `Checked in at ${today.checkInLabel || '—'}, checked out at ${today.checkOutLabel || '—'}.`;
  } else if (onShift) {
    title = `Checked in at ${today.checkInLabel}`;
    message = `Stay at the branch (within ${todayData?.geofenceMeters || 200}m). Check-out only works at the branch location.`;
  } else if (windowInfo?.isHoliday) {
    title = 'Sunday holiday';
    message = 'No check-in needed today.';
  } else if (!windowInfo?.hasBatches) {
    title = 'No batch hours assigned';
    message = 'Ask the owner to assign your batch timings.';
  } else if (windowInfo?.canCheckIn) {
    title = 'Ready to check in';
    message = `${formatBatchRange(windowInfo.activeBatch)} is live. Check in only at the branch location.`;
  } else {
    title = upcoming ? `Check-in opens at ${formatTime12(upcoming.startTime)}` : 'No more batches today';
    message = upcoming
      ? `Your next batch is ${formatBatchRange(upcoming)}.`
      : 'Check-in is closed for today.';
  }

  const requiredLabel = today?.requiredLabel || windowInfo?.requiredLabel || null;

  const checkInState = checkedIn
    ? 'done'
    : windowInfo?.isHoliday
      ? 'holiday'
      : !windowInfo?.hasBatches
        ? 'locked'
        : windowInfo?.canCheckIn
          ? 'ready'
          : upcoming
            ? 'waiting'
            : 'closed';

  const checkInHint = {
    holiday: 'Sunday holiday',
    locked: 'Batch hours not assigned yet',
    ready: `${formatBatchRange(windowInfo?.activeBatch)} · must be at branch`,
    waiting: upcoming ? `Opens at ${formatTime12(upcoming.startTime)}` : '',
    closed: 'Closed for today',
  }[checkInState];

  const checkOutState = checkedOut ? 'done' : onShift ? 'ready' : windowInfo?.isHoliday ? 'holiday' : 'locked';
  const checkOutHint = {
    holiday: 'Enjoy your day off',
    locked: 'Available after check-in',
    ready: requiredLabel
      ? `Must be at branch · stay ${requiredLabel} for present`
      : 'Must check out at the branch',
  }[checkOutState];

  const createdYmd = todayData?.trainerCreatedAt ? ymdIst(todayData.trainerCreatedAt) : null;
  const joiningYmd = todayData?.trainerJoiningDate ? ymdIst(todayData.trainerJoiningDate) : null;
  const beforeTracking = (ymd) =>
    (createdYmd && ymd <= createdYmd) || (joiningYmd && ymd < joiningYmd);

  const recordsByDay = Object.fromEntries(weekRecords.map((r) => [ymdIst(r.date), r]));
  const weekRows = Array.from({ length: 7 }, (_, index) => {
    const ymd = addDaysYmd(weekStart, index);
    const record = recordsByDay[ymd];
    const sunday = weekdayOf(ymd) === 0;
    const base = { ymd, sunday, isToday: ymd === todayYmd, record };
    if (record) return { ...base, kind: 'record', status: record.status, remark: remarkFor(record) };
    if (sunday) return { ...base, kind: 'record', status: 'holiday', remark: 'Sunday' };
    if (ymd > todayYmd) return { ...base, kind: 'upcoming' };
    if (ymd === todayYmd) return { ...base, kind: 'pending' };
    if (beforeTracking(ymd)) return { ...base, kind: 'none', remark: 'Before joining' };
    return { ...base, kind: 'record', status: 'absent', remark: 'No check-in' };
  });

  const { monthKey, number: weekNumber } = weekMeta(weekStart);
  const currentMonthKey = weekMeta(currentWeekStart).monthKey;
  const isRunningWeek = weekStart === currentWeekStart;
  const weekEnd = addDaysYmd(weekStart, 6);
  const weekRangeLabel = `${labelFor(weekStart, { weekday: 'short', day: 'numeric', month: 'short' })} – ${labelFor(
    weekEnd,
    { weekday: 'short', day: 'numeric', month: 'short' }
  )}`;

  const goToMonth = (delta) => {
    const target = shiftMonth(monthKey, delta);
    setWeekStart(target === currentMonthKey ? currentWeekStart : firstWeekOfMonth(target));
  };

  const batchPolicy = batches.length
    ? batches.map((b) => `${formatBatchRange(b)} (min ${formatDuration(requiredForBatch(b))})`).join(', ')
    : 'No batch hours assigned';

  const liveDistance =
    locationState.status === 'ready' && branchLocation
      ? distanceMetersBetween(locationState, branchLocation)
      : null;
  const liveAllowance = locationState.status === 'ready' ? gpsAllowanceFor(locationState) : null;
  const distanceLooksWrong =
    liveDistance != null && liveAllowance != null && liveDistance > liveAllowance;

  const locationHelper =
    locationState.status === 'loading'
      ? 'Getting GPS… keep location on and wait near a window.'
      : locationState.status === 'ready'
        ? `GPS ready (±${Math.round(locationState.accuracy || 0)}m)${
            liveDistance != null
              ? ` · about ${Math.round(liveDistance)} m from the branch (limit ${Math.round(liveAllowance)} m)`
              : ''
          }${distanceLooksWrong ? ' — if you are at the branch, refresh GPS before saving.' : '. Confirm to save.'}`
        : locationState.status === 'error'
          ? locationState.message
          : 'Your GPS location will be saved with this selfie.';

  const navButton =
    'inline-flex items-center gap-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-40';

  const punchMode = checkedOut
    ? 'done'
    : checkOutState === 'ready'
      ? 'check-out'
      : checkInState === 'ready'
        ? 'check-in'
        : 'locked';

  const punchHint =
    punchMode === 'check-in'
      ? checkInHint
      : punchMode === 'check-out'
        ? checkOutHint
        : checkInHint || checkOutHint;

  const punchNote =
    punchMode === 'done'
      ? `${isPresent(today?.status) ? 'Present' : 'Absent'}${
          today?.workedLabel && today?.requiredLabel
            ? ` · ${today.workedLabel}/${today.requiredLabel}`
            : ''
        }`
      : today?.lateCheckIn && checkedIn
        ? 'Late check-in'
        : null;

  return (
    <div className="mx-auto max-w-6xl space-y-4 sm:space-y-6">
      <section className="mx-auto w-full max-w-sm overflow-hidden rounded-3xl border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-sm">
        <div className="relative px-5 pb-5 pt-5">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-brand-500/[0.08] to-transparent dark:from-brand-400/[0.12]"
            aria-hidden
          />

          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[var(--text-muted)]">
                {labelFor(todayYmd, { weekday: 'short', day: 'numeric', month: 'short' })} · <LiveClock />
              </p>
              <h1 className="mt-1.5 text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                {title}
              </h1>
              <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">{message}</p>
            </div>
            {today ? statusBadge(today.status) : null}
          </div>

          {batches.length ? (
            <p className="relative mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]">
              <Clock size={11} className="shrink-0" />
              <span className="truncate">{batches.map(formatBatchRange).join(' · ')}</span>
            </p>
          ) : null}

          <PunchDial
            mode={punchMode}
            checkInTime={today?.checkInLabel}
            checkOutTime={today?.checkOutLabel}
            checkInAt={today?.checkInTime}
            requiredMinutes={requiredMinutes}
            hint={punchHint}
            note={punchNote}
            onAction={() => openCamera(punchMode === 'check-out' ? 'out' : 'in')}
          />
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-sm sm:rounded-2xl">
        <div className="space-y-3 border-b border-[var(--surface-border)] px-4 py-4 sm:px-5 sm:py-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-[var(--text-primary)]">
              <CalendarDays size={18} className="text-brand-600" />
              Weekly attendance
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">Policy: {batchPolicy}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={navButton} onClick={() => setWeekStart(addDaysYmd(weekStart, -7))}>
              <ChevronLeft size={15} />
              Prev
            </button>
            <span className="rounded-xl bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
              W{weekNumber} · {weekRangeLabel}
            </span>
            <button
              type="button"
              className={navButton}
              onClick={() => setWeekStart(addDaysYmd(weekStart, 7))}
              disabled={weekStart >= currentWeekStart}
            >
              Next
              <ChevronRight size={15} />
            </button>
            {!isRunningWeek ? (
              <button
                type="button"
                onClick={() => setWeekStart(currentWeekStart)}
                className="text-xs font-semibold text-brand-700 dark:text-brand-300"
              >
                This week
              </button>
            ) : null}
            <button type="button" className={navButton} onClick={refreshAll} disabled={weekLoading}>
              <RefreshCw size={14} className={weekLoading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={navButton} onClick={() => goToMonth(-1)}>
              Prev month
            </button>
            <span className="px-2 text-sm font-semibold text-[var(--text-primary)]">{monthLabel(monthKey)}</span>
            <button
              type="button"
              className={navButton}
              onClick={() => goToMonth(1)}
              disabled={monthKey >= currentMonthKey}
            >
              Next month
            </button>
          </div>
        </div>

        <AttendanceWeekTable rows={weekRows} labelFor={labelFor} loading={weekLoading} />
      </section>

      <CameraCapture
        open={!!camera}
        title={camera === 'in' ? 'Check-in selfie' : 'Check-out selfie'}
        helper={locationHelper}
        cameraOnly
        confirmDisabled={locationState.status === 'loading'}
        confirmLabel={
          locationState.status === 'error'
            ? 'Retry GPS & save'
            : distanceLooksWrong
              ? 'Refresh GPS & save'
              : camera === 'in'
                ? 'Confirm & save check-in'
                : 'Confirm & save check-out'
        }
        onClose={() => {
          setCamera(null);
          setLocationState({ status: 'idle' });
        }}
        onCapture={submit}
      />
    </div>
  );
}
