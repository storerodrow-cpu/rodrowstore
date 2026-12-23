import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { resolveCloudflareImageUrl } from '../lib/media';

interface FallbackImageProps {
  src?: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function FallbackImage({ src, alt, className = '', loading = 'lazy' }: FallbackImageProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = resolveCloudflareImageUrl(src);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-4 text-center ${className}`}
      >
        <Package className="w-7 h-7 text-[#081B33]/40 mb-1.5" />
        <span className="text-xs font-medium text-slate-600 line-clamp-2 max-w-[14rem]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
