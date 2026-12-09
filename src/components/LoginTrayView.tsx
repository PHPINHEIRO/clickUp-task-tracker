import React, { useRef, useState } from 'react';
import { WORKDAY_OPTIONS } from '../data/initialState';
import { WorkdayKey } from '../types';
import { MaterialIcon } from './MaterialIcon';

interface LoginTrayViewProps {
  weeklyHours: number;
  workdays: WorkdayKey[];
  onChangeWeeklyHours: (hours: number) => void;
  onToggleWorkday: (day: WorkdayKey) => void;
  onConnectOAuth: () => void;
  onConnectToken: (token: string) => void;
  onGoToTasks: () => void;
}

export const LoginTrayView: React.FC<LoginTrayViewProps> = ({
  weeklyHours,
  workdays,
  onChangeWeeklyHours,
  onToggleWorkday,
  onConnectOAuth,
  onConnectToken,
  onGoToTasks,
}) => {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [isConnectingOAuth, setIsConnectingOAuth] = useState(false);
  const tokenInputRef = useRef<HTMLInputElement>(null);

  const safeHours = Math.max(1, weeklyHours || 40);
  const activeDaysCount = workdays.length;
  const perDay = activeDaysCount > 0 ? safeHours / activeDaysCount : 0;
  const dailyAvgLabel = `${perDay.toFixed(1).replace('.', ',')}h/dia`;

  const handleOAuthClick = () => {
    setIsConnectingOAuth(true);
    window.setTimeout(() => {
      setIsConnectingOAuth(false);
      onConnectOAuth();
    }, 240);
  };

  const handleTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setTokenError('Cole um API Token válido do ClickUp para continuar.');
      tokenInputRef.current?.focus();
      return;
    }
    setTokenError(null);
    onConnectToken(trimmed);
  };

  return (
    <div className="min-h-screen sm:min-h-[760px] w-full max-w-[400px] mx-auto bg-surface flex flex-col border-x border-outline-variant sm:border sm:rounded-md sm:overflow-hidden sm:shadow-2xl">
      {/* Tray Header */}
      <header className="bg-surface border-b border-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-8 h-8 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center shrink-0">
            <MaterialIcon name="timer" className="text-[18px]" filled />
          </div>
          <span className="font-title text-title-md text-on-surface whitespace-nowrap shrink-0">
            PulseTray
          </span>
        </div>

        <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant whitespace-nowrap shrink-0">
          v1.4
        </span>
      </header>

      {/* Main Auth Content */}
      <main className="flex-1 px-gutter-lg py-gutter-xl flex flex-col justify-between gap-gutter-xl">
        <div className="flex flex-col gap-gutter-lg">
          {/* Intro */}
          <section className="flex flex-col gap-gutter-sm">
            <h1 className="font-headline text-headline-lg text-on-surface text-balance">
              Conectar ao ClickUp
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Entre na sua conta para sincronizar tarefas, iniciar o cronômetro e mudar status direto da bandeja do sistema.
            </p>
          </section>

          {/* Primary OAuth2 Flow (Single Hero Conic Border Element) */}
          <section aria-label="Autenticação OAuth2">
            <div className="conic-ring rounded-md">
              <article className="w-full p-gutter-lg bg-surface-container-lowest rounded-md flex flex-col gap-gutter-md">
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex flex-col gap-gutter-xs">
                    <h2 className="font-title text-title-md text-on-surface">
                      Login com OAuth2
                    </h2>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      Fluxo recomendado. Abre o navegador para autorizar com segurança.
                    </p>
                  </div>
                  <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-tertiary-container text-on-tertiary-container shrink-0 whitespace-nowrap">
                    Padrão
                  </span>
                </div>

                <ul className="flex flex-col gap-gutter-xs text-on-surface-variant">
                  <li className="flex items-center gap-gutter-sm">
                    <MaterialIcon name="check_circle" className="text-[18px] text-secondary shrink-0" />
                    <span className="font-body text-body-sm">Ler tarefas atribuídas a você</span>
                  </li>
                  <li className="flex items-center gap-gutter-sm">
                    <MaterialIcon name="check_circle" className="text-[18px] text-secondary shrink-0" />
                    <span className="font-body text-body-sm">Iniciar e pausar time tracking</span>
                  </li>
                  <li className="flex items-center gap-gutter-sm">
                    <MaterialIcon name="check_circle" className="text-[18px] text-secondary shrink-0" />
                    <span className="font-body text-body-sm">Atualizar status sem abrir o navegador</span>
                  </li>
                </ul>

                <button
                  id="oauth-btn"
                  type="button"
                  onClick={handleOAuthClick}
                  disabled={isConnectingOAuth}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md bg-primary text-on-primary rounded-full font-label text-label-lg border border-primary hover:bg-primary-container transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer disabled:opacity-75 whitespace-nowrap"
                >
                  <MaterialIcon name={isConnectingOAuth ? 'sync' : 'login'} className={`text-[18px] ${isConnectingOAuth ? 'animate-spin' : ''}`} />
                  <span>{isConnectingOAuth ? 'Autorizando...' : 'Conectar com ClickUp'}</span>
                </button>
              </article>
            </div>
          </section>

          {/* Divider */}
          <div className="flex items-center gap-gutter-md">
            <div className="h-px flex-1 bg-outline-variant" />
            <span className="font-mono text-mono-sm text-on-surface-variant whitespace-nowrap">
              OU USE UM TOKEN PESSOAL
            </span>
            <div className="h-px flex-1 bg-outline-variant" />
          </div>

          {/* Secondary API Token Flow */}
          <section aria-label="Autenticação via API Token">
            <form
              id="token-form"
              onSubmit={handleTokenSubmit}
              className="p-gutter-md bg-surface-container-low rounded-md border border-outline-variant flex flex-col gap-gutter-md"
            >
              <label className="flex flex-col gap-gutter-xs w-full">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-lg text-on-surface">
                    Personal API Token
                  </span>
                  <button
                    id="toggle-token-visibility"
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    className="font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    {showToken ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                <input
                  ref={tokenInputRef}
                  id="api-token-input"
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    if (tokenError) setTokenError(null);
                  }}
                  placeholder="pk_94827104_X8K2M..."
                  aria-describedby="api-token-hint"
                  aria-invalid={tokenError ? 'true' : undefined}
                  className="w-full px-gutter-md py-gutter-sm bg-surface-container-lowest text-on-surface font-mono text-mono-sm rounded-sm border border-outline-variant placeholder:text-outline focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
                />
                <span id="api-token-hint" className="font-body text-body-sm text-on-surface-variant">
                  Encontre em{' '}
                  <a
                    href="https://app.clickup.com/settings/apps"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-on-surface underline decoration-secondary decoration-2 underline-offset-4 hover:text-secondary transition-colors duration-150"
                  >
                    Configurações → Apps
                  </a>{' '}
                  no ClickUp.
                </span>
              </label>

              <button
                id="token-submit-btn"
                type="submit"
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm bg-surface-container-lowest text-on-surface rounded-full font-label text-label-lg border border-outline-variant hover:border-secondary transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer whitespace-nowrap"
              >
                <MaterialIcon name="key" className="text-[18px]" />
                <span>Conectar com API Token</span>
              </button>

              {tokenError && (
                <p id="token-feedback" className="font-body text-body-sm text-error" role="alert">
                  {tokenError}
                </p>
              )}
            </form>
          </section>

          {/* Weekly Workload & Working Days */}
          <section aria-label="Jornada semanal">
            <div className="p-gutter-md bg-surface-container-lowest rounded-md border border-outline-variant flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs">
                  <h2 className="font-label text-label-lg text-on-surface">
                    Jornada semanal
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Base para calcular suas metas diária e semanal.
                  </p>
                </div>
                <span
                  id="daily-avg-badge"
                  className="font-mono text-mono-sm tabular-nums px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container shrink-0 whitespace-nowrap"
                >
                  {dailyAvgLabel}
                </span>
              </div>

              <label className="flex items-center justify-between gap-gutter-md">
                <span className="font-body text-body-md text-on-surface">
                  Carga horária semanal
                </span>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <input
                    id="weekly-hours-input"
                    type="number"
                    min={1}
                    max={168}
                    value={weeklyHours}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChangeWeeklyHours(Number.isFinite(val) ? Math.min(168, Math.max(1, val)) : 40);
                    }}
                    aria-label="Carga horária semanal em horas"
                    className="w-20 px-gutter-sm py-gutter-xs text-center bg-surface-container-low text-on-surface font-mono text-mono-sm tabular-nums rounded-sm border border-outline-variant focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none"
                  />
                  <span className="font-mono text-mono-sm text-on-surface-variant">horas</span>
                </div>
              </label>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Dias trabalhados
                </span>
                <div id="workdays-bar" className="grid grid-cols-7 gap-gutter-xs">
                  {WORKDAY_OPTIONS.map((day) => {
                    const isPressed = workdays.includes(day.key);
                    return (
                      <button
                        key={day.key}
                        type="button"
                        aria-pressed={isPressed}
                        onClick={() => onToggleWorkday(day.key)}
                        className={
                          isPressed
                            ? 'py-gutter-xs rounded-full bg-primary text-on-primary border border-primary font-label text-label-sm text-center transition-colors duration-150 cursor-pointer whitespace-nowrap'
                            : 'py-gutter-xs rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant hover:border-secondary font-label text-label-sm text-center transition-colors duration-150 cursor-pointer whitespace-nowrap'
                        }
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <footer className="pt-gutter-md border-t border-outline-variant flex items-center justify-between gap-gutter-sm">
          <span className="font-body text-body-sm text-on-surface-variant">
            Armazenado no cofre local
          </span>
          <button
            type="button"
            onClick={onGoToTasks}
            className="font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 inline-flex items-center gap-gutter-xs hover:text-secondary transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Ver tarefas</span>
            <MaterialIcon name="arrow_forward" className="text-[14px]" />
          </button>
        </footer>
      </main>
    </div>
  );
};
