import { Check, Crosshair, ExternalLink, Link2, MapPinned, Navigation } from 'lucide-react';
import { cn } from '../../utils/format';

const METHODS = [
  {
    id: 'gps',
    title: 'Current location',
    hint: 'Best when you are at the gym',
    icon: Navigation,
  },
  {
    id: 'maps',
    title: 'Google Maps link',
    hint: 'Paste a share URL',
    icon: Link2,
  },
];

export default function BranchLocationPicker({
  method,
  onMethodChange,
  location,
  mapsUrlInput,
  onMapsUrlChange,
  locating,
  applyingMaps,
  onCaptureGps,
  onApplyMapsUrl,
  geofenceRegister,
}) {
  const ready = location?.lat != null && location?.lng != null;
  const previewUrl = location?.mapsUrl || mapsUrlInput || null;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 px-4 py-4 text-white sm:px-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
            <MapPinned size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
              Step 2 · Pin location
            </p>
            <h3 className="mt-1 text-base font-semibold tracking-tight">Where is this branch?</h3>
            <p className="mt-1 text-sm leading-relaxed text-white/65">
              Trainers can check in and check out only inside this area.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            How do you want to set it?
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {METHODS.map((item) => {
              const Icon = item.icon;
              const active = method === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onMethodChange(item.id)}
                  className={cn(
                    'group relative rounded-2xl border px-3.5 py-3.5 text-left transition',
                    active
                      ? 'border-slate-900 bg-slate-900 text-white shadow-md'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition',
                        active ? 'bg-white/12 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'
                      )}
                    >
                      <Icon size={16} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{item.title}</span>
                      <span
                        className={cn(
                          'mt-0.5 block text-xs leading-snug',
                          active ? 'text-white/65' : 'text-slate-500'
                        )}
                      >
                        {item.hint}
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {method === 'gps' ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <Crosshair size={20} className="text-slate-800" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900">Stand at the gym entrance</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              Allow location access, then capture once. We use this point for the 200m check-in zone.
            </p>
            <button
              type="button"
              onClick={onCaptureGps}
              disabled={locating}
              className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              <Crosshair size={15} />
              {locating ? 'Getting precise GPS…' : ready ? 'Recapture location' : 'Use current location'}
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-sm font-semibold text-slate-900">Paste Google Maps share link</p>
            <ol className="mt-2 space-y-1 text-xs leading-relaxed text-slate-500">
              <li>1. Open the gym on Google Maps</li>
              <li>2. Tap Share → Copy link</li>
              <li>3. Paste below and apply</li>
            </ol>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                value={mapsUrlInput}
                onChange={(e) => onMapsUrlChange(e.target.value)}
                placeholder="https://maps.app.goo.gl/... or maps.google.com/..."
                className="min-w-0 flex-1"
                aria-label="Google Maps URL"
              />
              <button
                type="button"
                onClick={onApplyMapsUrl}
                disabled={applyingMaps || !mapsUrlInput.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                <Link2 size={15} />
                {applyingMaps ? 'Reading link…' : 'Apply link'}
              </button>
            </div>
          </div>
        )}

        <div
          className={cn(
            'rounded-2xl border px-4 py-3.5 transition',
            ready
              ? 'border-emerald-200 bg-emerald-50/90'
              : 'border-amber-200 bg-amber-50/80'
          )}
        >
          {ready ? (
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                <Check size={14} strokeWidth={2.5} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-emerald-950">Location locked in</p>
                <p className="mt-0.5 font-mono text-xs text-emerald-900/80">
                  {Number(location.lat).toFixed(5)}, {Number(location.lng).toFixed(5)}
                  {location.accuracy != null ? ` · ±${Math.round(location.accuracy)}m` : ''}
                </p>
                {location.address ? (
                  <p className="mt-1 text-xs leading-relaxed text-emerald-900/75">{location.address}</p>
                ) : null}
                {previewUrl ? (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 underline decoration-emerald-300 underline-offset-2"
                  >
                    Preview on Google Maps
                    <ExternalLink size={12} />
                  </a>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-sm text-amber-950">
              <span className="font-semibold">Almost there.</span> Choose a method above and set the
              branch pin before saving.
            </p>
          )}
        </div>

        <div className="border-t border-slate-100 pt-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">Check-in radius</p>
              <p className="text-xs text-slate-500">
                Trainers outside this distance cannot check in or check out.
              </p>
            </div>
            <div className="mt-2 flex items-center gap-2 sm:mt-0">
              <input
                type="number"
                min={50}
                max={2000}
                step={10}
                className="w-28"
                {...geofenceRegister}
              />
              <span className="text-sm font-medium text-slate-500">meters</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
