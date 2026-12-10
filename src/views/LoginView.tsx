import { openUrl } from '@tauri-apps/plugin-opener';
import { type FormEvent, useRef, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { IconButton } from '../components/IconButton';
import { MaterialIcon } from '../components/MaterialIcon';
import { t } from '../i18n/pt-BR';

interface LoginViewProps {
  onSubmit: (token: string) => Promise<void>;
  onBack?: () => void;
}

const SETTINGS_URL = 'https://app.clickup.com/settings/apps';

export function LoginView({ onSubmit, onBack }: LoginViewProps) {
  const [token, setToken] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setError(t.login.emptyToken);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(trimmed);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AppHeader title={t.appName}>
        {onBack && <IconButton icon="arrow_back" label={t.back} size="sm" onClick={onBack} />}
      </AppHeader>

      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-xl flex flex-col gap-gutter-lg">
        <section className="flex flex-col gap-gutter-sm">
          <h1 className="font-headline text-headline-lg text-on-surface text-balance">{t.login.title}</h1>
          <p className="font-body text-body-md text-on-surface-variant text-pretty">{t.login.intro}</p>
        </section>

        <section aria-label={t.login.oauthTitle}>
          <article className="w-full p-gutter-lg bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col gap-gutter-md opacity-70">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-title text-title-md text-on-surface">{t.login.oauthTitle}</h2>
                <p className="font-body text-body-sm text-on-surface-variant">{t.login.oauthDesc}</p>
              </div>
              <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-tertiary-container text-on-tertiary-container shrink-0 whitespace-nowrap">
                {t.login.oauthBadge}
              </span>
            </div>
            <ul className="flex flex-col gap-gutter-xs text-on-surface-variant">
              {t.login.permissions.map((p) => (
                <li key={p} className="flex items-center gap-gutter-sm">
                  <MaterialIcon name="check_circle" className="text-[18px] text-secondary shrink-0" />
                  <span className="font-body text-body-sm">{p}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md bg-primary text-on-primary rounded-full font-label text-label-lg border border-primary opacity-50 cursor-not-allowed whitespace-nowrap"
            >
              <MaterialIcon name="login" className="text-[18px]" />
              <span>{t.login.oauthButton}</span>
            </button>
          </article>
        </section>

        <div className="flex items-center gap-gutter-md">
          <div className="h-px flex-1 bg-outline-variant" />
          <span className="font-mono text-mono-sm text-on-surface-variant whitespace-nowrap">{t.login.divider}</span>
          <div className="h-px flex-1 bg-outline-variant" />
        </div>

        <section aria-label={t.login.tokenLabel}>
          <div className="conic-ring rounded-md">
            <form
              onSubmit={submit}
              className="p-gutter-md bg-surface-container-lowest rounded-md flex flex-col gap-gutter-md"
            >
              <label className="flex flex-col gap-gutter-xs w-full">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-lg text-on-surface">{t.login.tokenLabel}</span>
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    className="font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 cursor-pointer"
                  >
                    {show ? t.login.hide : t.login.show}
                  </button>
                </div>
                <input
                  ref={inputRef}
                  type={show ? 'text' : 'password'}
                  value={token}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setToken(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="pk_12345678_ABCDEF..."
                  aria-invalid={error ? 'true' : undefined}
                  className="w-full px-gutter-md py-gutter-sm bg-surface-container-low text-on-surface font-mono text-mono-sm rounded-sm border border-outline-variant placeholder:text-outline focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
                />
                <span className="font-body text-body-sm text-on-surface-variant">
                  {t.login.hintBefore}{' '}
                  <button
                    type="button"
                    onClick={() => openUrl(SETTINGS_URL)}
                    className="text-on-surface underline decoration-secondary decoration-2 underline-offset-4 hover:text-secondary cursor-pointer"
                  >
                    {t.login.hintLink}
                  </button>{' '}
                  {t.login.hintAfter}
                </span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm bg-primary text-on-primary rounded-full font-label text-label-lg border border-primary hover:bg-primary-container transition-colors duration-150 cursor-pointer disabled:opacity-75 whitespace-nowrap"
              >
                <MaterialIcon name={busy ? 'sync' : 'key'} className={`text-[18px] ${busy ? 'animate-spin' : ''}`} />
                <span>{busy ? t.login.submitting : t.login.submit}</span>
              </button>

              {error && (
                <p className="font-body text-body-sm text-error" role="alert">
                  {error}
                </p>
              )}
            </form>
          </div>
        </section>

        <p className="font-body text-body-sm text-on-surface-variant inline-flex items-center gap-gutter-xs">
          <MaterialIcon name="lock" className="text-[16px]" />
          {t.login.vault}
        </p>
      </main>
    </>
  );
}
