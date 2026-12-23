import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface OrderQrCodeProps {
  value: string;
  size?: number;
  label?: string;
}

export function OrderQrCode({ value, size = 84, label = 'Scan to track' }: OrderQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#081B33',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="border border-slate-200 rounded bg-slate-50 flex items-center justify-center text-[9px] text-slate-400"
      >
        QR
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <img
        src={dataUrl}
        alt={`QR code for ${value}`}
        width={size}
        height={size}
        className="border border-slate-200 rounded bg-white p-0.5"
      />
      {label && <span className="text-[9px] font-medium text-slate-500 whitespace-nowrap">{label}</span>}
    </div>
  );
}
