import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { useEffect, useState } from 'react';
import { t } from '../i18n/pt-BR';
import { Banner } from './Banner';

export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    check()
      .then(setUpdate)
      .catch(() => setUpdate(null)); // sem rede, repo privado ou build de dev: ignora
  }, []);

  if (!update) return null;

  return (
    <Banner
      tone={failed ? 'error' : 'info'}
      icon={failed ? 'error' : 'system_update'}
      message={failed ? t.update.failed : t.update.available(update.version)}
      action={{
        label: busy ? t.update.installing : t.update.install,
        disabled: busy,
        onClick: async () => {
          setBusy(true);
          setFailed(false);
          try {
            await update.downloadAndInstall();
            await relaunch();
          } catch (e) {
            console.error('update', e);
            setFailed(true);
          } finally {
            setBusy(false);
          }
        },
      }}
    />
  );
}
