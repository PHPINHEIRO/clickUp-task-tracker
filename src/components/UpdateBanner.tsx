import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { useEffect, useState } from 'react';
import { t } from '../i18n/pt-BR';
import { Banner } from './Banner';

export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    check()
      .then(setUpdate)
      .catch(() => setUpdate(null)); // sem rede, repo privado ou build de dev: ignora
  }, []);

  if (!update) return null;

  return (
    <Banner
      tone="info"
      icon="system_update"
      message={t.update.available(update.version)}
      action={{
        label: busy ? t.update.installing : t.update.install,
        disabled: busy,
        onClick: async () => {
          setBusy(true);
          try {
            await update.downloadAndInstall();
            await relaunch();
          } finally {
            setBusy(false);
          }
        },
      }}
    />
  );
}
