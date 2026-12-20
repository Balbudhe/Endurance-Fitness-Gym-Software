import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import Modal from '../common/Modal';
import { formatDateTime } from '../../utils/format';

const osmEmbed = (location) => {
  const pad = 0.004;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${location.lng - pad}%2C${location.lat - pad}%2C${location.lng + pad}%2C${location.lat + pad}&layer=mapnik&marker=${location.lat}%2C${location.lng}`;
};

const coordLabel = (location) =>
  `${Number(location.lat).toFixed(6)}, ${Number(location.lng).toFixed(6)}`;

const directionsUrl = (location) =>
  `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`;

export default function LocationMapModal({ open, location, title = 'Location', updatedAt, onClose }) {
  if (!open || location?.lat == null || location?.lng == null) return null;

  return (
    <Modal open={open} title={title} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="flex items-start gap-2 text-sm text-[var(--text-primary)]">
          <MapPin size={16} className="mt-0.5 shrink-0 text-brand-600" />
          <div className="min-w-0">
            <p className="font-semibold leading-5">
              {location.address || coordLabel(location)}
            </p>
            <p className="mt-1 text-xs font-medium text-[var(--text-muted)]">
              {coordLabel(location)}
              {location.accuracy != null ? ` · ±${Math.round(location.accuracy)}m` : ''}
              {updatedAt ? ` · Updated ${formatDateTime(updatedAt)}` : ''}
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-muted)]">
          <iframe
            title="Attendance location map"
            src={osmEmbed(location)}
            className="h-[min(55vh,420px)] w-full border-0"
            loading="lazy"
          />
        </div>

        <a
          href={directionsUrl(location)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600"
        >
          <Navigation size={16} />
          Get directions
          <ExternalLink size={14} className="opacity-80" />
        </a>
      </div>
    </Modal>
  );
}
