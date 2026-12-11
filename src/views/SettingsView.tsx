import { getVersion } from '@tauri-apps/api/app';
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';
import { useEffect, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { IconButton } from '../components/IconButton';
import { MaterialIcon } from '../components/MaterialIcon';
import { Toggle } from '../components/Toggle';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import { formatGoalHours } from '../lib/timer';
import type { AccountSettings, Runner, Snapshot } from '../lib/types';

interface SettingsViewProps {
  snapshot: Snapshot;
  run: Runner;
  onBack: () => void;
}

const CARD = 'p-gutter-md bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col gap-gutter-md';

export function SettingsView({ snapshot, run, onBack }: SettingsViewProps) {
  const [form, setForm] = useState<AccountSettings>(snapshot.settings);
  const [shortcut, setShortcut] = useState(snapshot.appSettings.shortcut);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    isEnabled()
      .then(setAutostart)
      .catch(() => setAutostart(null));
  }, []);

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(null));
  }, []);

  const perDay = form.weeklyHours / Math.max(1, form.workdays.length);

  const toggleDay = (day: number) => {
    setSaved(false);
    setForm((prev) => {
      const has = prev.workdays.includes(day);
      if (has && prev.workdays.length === 1) return prev;
      const workdays = has ? prev.workdays.filter((d) => d !== day) : [...prev.workdays, day].sort();
      return { ...prev, workdays };
    });
  };

  const save = async () => {
    const ok = await run(async () => {
      await api.updateSettings(form);
      if (shortcut.trim() !== snapshot.appSettings.shortcut) await api.setShortcut(shortcut.trim());
    });
    setSaved(ok);
  };

  const toggleAutostart = (on: boolean) =>
    run(async () => {
      if (on) await enable();
      else await disable();
      setAutostart(await isEnabled());
    });

  return (
    <>
      <AppHeader title={t.settings.title}>
        <IconButton icon="arrow_back" label={t.back} size="sm" onClick={onBack} />
      </AppHeader>

      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
        <section aria-label={t.settings.journey} className={CARD}>
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-label text-label-lg text-on-surface">{t.settings.journey}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{t.settings.journeyHint}</p>
            </div>
            <span className="font-mono text-mono-sm tabular-nums px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container shrink-0 whitespace-nowrap">
              {t.settings.perDay(formatGoalHours(Math.round(perDay * 10) / 10))}
            </span>
          </div>

          <label className="flex items-center justify-between gap-gutter-md">
            <span className="font-body text-body-md text-on-surface">{t.settings.weeklyHours}</span>
            <span className="flex items-center gap-gutter-xs shrink-0">
              <input
                type="number"
                min={1}
                max={168}
                step={0.5}
                value={form.weeklyHours}
                onChange={(e) => {
                  setSaved(false);
                  const v = Number(e.target.value);
                  setForm((prev) => ({ ...prev, weeklyHours: Number.isFinite(v) ? Math.min(168, Math.max(1, v)) : 40 }));
                }}
                className="w-20 px-gutter-sm py-gutter-xs text-center bg-surface-container-low text-on-surface font-mono text-mono-sm tabular-nums rounded-sm border border-outline-variant focus:border-secondary focus:outline-none"
              />
              <span className="font-mono text-mono-sm text-on-surface-variant">{t.settings.hours}</span>
            </span>
          </label>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-variant">{t.settings.workdays}</span>
            <div className="grid grid-cols-7 gap-gutter-xs">
              {t.workdays.map((label, i) => {
                const day = i + 1;
                const on = form.workdays.includes(day);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day)}
                    className={
                      on
                        ? 'py-gutter-xs rounded-full bg-primary text-on-primary border border-primary font-label text-label-sm cursor-pointer'
                        : 'py-gutter-xs rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant hover:border-secondary font-label text-label-sm cursor-pointer'
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className={CARD}>
          <Toggle
            label={t.settings.pill}
            hint={t.settings.pillHint}
            checked={form.showPill}
            onChange={(showPill) => {
              setSaved(false);
              setForm((prev) => ({ ...prev, showPill }));
            }}
          />
          <Toggle
            label={t.settings.autostart}
            checked={autostart ?? false}
            disabled={autostart === null}
            onChange={toggleAutostart}
          />
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-body-md text-on-surface">{t.settings.shortcut}</span>
            <input
              type="text"
              value={shortcut}
              onChange={(e) => {
                setSaved(false);
                setShortcut(e.target.value);
              }}
              spellCheck={false}
              className="w-full px-gutter-sm py-gutter-xs bg-surface-container-low text-on-surface font-mono text-mono-sm rounded-sm border border-outline-variant focus:border-secondary focus:outline-none"
            />
            <span className="font-body text-body-sm text-on-surface-variant">{t.settings.shortcutHint}</span>
          </label>
        </section>

        <button
          type="button"
          onClick={save}
          className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm bg-primary text-on-primary rounded-full font-label text-label-lg border border-primary hover:bg-primary-container cursor-pointer"
        >
          <MaterialIcon name={saved ? 'check' : 'save'} className="text-[18px]" />
          {saved ? t.settings.saved : t.settings.save}
        </button>

        {version && (
          <p className="text-center font-mono text-mono-sm text-on-surface-variant">{t.settings.version(version)}</p>
        )}
      </main>
    </>
  );
}
