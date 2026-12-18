import { useEffect } from 'react';
import { useStoreSettings } from '../hooks/useSettings';

export function AnalyticsScripts() {
  const { data: settings } = useStoreSettings();

  useEffect(() => {
    const gaId = settings?.gaMeasurementId?.trim();
    if (gaId && /^G-[A-Z0-9]+$/.test(gaId) && !document.getElementById('rodrow-ga-script')) {
      const s = document.createElement('script');
      s.id = 'rodrow-ga-script';
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
      document.head.appendChild(s);

      const inline = document.createElement('script');
      inline.id = 'rodrow-ga-inline';
      inline.textContent = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`;
      document.head.appendChild(inline);
    }

    const pixelId = settings?.metaPixelId?.trim();
    if (pixelId && /^[0-9]{6,22}$/.test(pixelId) && !document.getElementById('rodrow-pixel-inline')) {
      const p = document.createElement('script');
      p.id = 'rodrow-pixel-inline';
      p.textContent = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');`;
      document.head.appendChild(p);
    }
  }, [settings?.gaMeasurementId, settings?.metaPixelId]);

  return null;
}
