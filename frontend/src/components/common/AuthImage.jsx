import { useEffect, useState } from 'react';
import { toApiPath } from '../../config/apiBase';
import api from '../../services/api';

export default function AuthImage({ src, alt = '', className = '' }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl;
    let cancelled = false;

    const load = async () => {
      setFailed(false);
      setUrl(null);
      const path = toApiPath(src);
      if (!path) return;

      try {
        if (/^https?:\/\//i.test(path)) {
          if (!cancelled) setUrl(path);
          return;
        }

        const { data, headers } = await api.get(path, { responseType: 'blob' });
        const contentType = headers?.['content-type'] || '';
        if (contentType.includes('application/json')) {
          throw new Error('Invalid image response');
        }
        objectUrl = URL.createObjectURL(data);
        if (!cancelled) setUrl(objectUrl);
      } catch {
        if (!cancelled) {
          setUrl(null);
          setFailed(true);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex max-w-full shrink-0 items-center justify-center bg-[var(--surface-muted)] text-[10px] text-[var(--text-muted)] ${className}`}
        title={failed ? 'Photo unavailable' : undefined}
        aria-hidden={!failed}
      >
        {failed ? '!' : null}
      </div>
    );
  }

  if (!url) {
    return (
      <div
        className={`max-w-full shrink-0 animate-pulse bg-[var(--surface-muted)] ${className}`}
        aria-hidden
      />
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      className={`block max-w-full shrink-0 object-cover ${className}`}
      draggable={false}
    />
  );
}
