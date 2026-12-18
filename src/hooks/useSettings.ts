import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { setCloudflareCdnBase, setR2UploadWorkerUrl } from '../lib/env';
import { DEFAULT_SETTINGS } from '../lib/seedData';
import type { StoreSettings } from '../types/store';

export function useStoreSettings() {
  return useQuery<StoreSettings>({
    queryKey: ['store-settings'],
    staleTime: 60_000,
    placeholderData: DEFAULT_SETTINGS,
    queryFn: async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'store'));
        if (!snap.exists()) {
          setCloudflareCdnBase(DEFAULT_SETTINGS.cloudflareCdnBase);
          setR2UploadWorkerUrl(DEFAULT_SETTINGS.r2UploadWorkerUrl);
          return DEFAULT_SETTINGS;
        }
        const data = snap.data() as Partial<StoreSettings>;
        const merged: StoreSettings = {
          ...DEFAULT_SETTINGS,
          ...data,
          paymentMethods: {
            ...DEFAULT_SETTINGS.paymentMethods,
            ...(data.paymentMethods || {}),
            cod: {
              ...DEFAULT_SETTINGS.paymentMethods.cod,
              ...(data.paymentMethods?.cod || {}),
            },
          },
          updatedAt:
            typeof data.updatedAt === 'string'
              ? data.updatedAt
              : new Date().toISOString(),
        };
        setCloudflareCdnBase(merged.cloudflareCdnBase);
        setR2UploadWorkerUrl(merged.r2UploadWorkerUrl);
        return merged;
      } catch {
        setCloudflareCdnBase(DEFAULT_SETTINGS.cloudflareCdnBase);
        setR2UploadWorkerUrl(DEFAULT_SETTINGS.r2UploadWorkerUrl);
        return DEFAULT_SETTINGS;
      }
    },
  });
}
