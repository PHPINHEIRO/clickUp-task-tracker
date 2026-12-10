import { useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { IconButton } from '../components/IconButton';
import { MaterialIcon } from '../components/MaterialIcon';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import type { Runner, Snapshot } from '../lib/types';

interface AccountsViewProps {
  snapshot: Snapshot;
  run: Runner;
  onBack: () => void;
  onAddAccount: () => void;
}

export function AccountsView({ snapshot, run, onBack, onAddAccount }: AccountsViewProps) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const active = snapshot.activeAccount;

  return (
    <>
      <AppHeader title={t.accounts.title}>
        <IconButton icon="arrow_back" label={t.back} size="sm" onClick={onBack} />
      </AppHeader>
      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-md flex flex-col gap-gutter-md">
        {active && snapshot.teams.length > 1 && (
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-variant">{t.accounts.workspace}</span>
            <select
              value={active.activeTeamId ?? ''}
              onChange={(e) => run(() => api.selectTeam(e.target.value))}
              className="w-full px-gutter-sm py-gutter-sm bg-surface-container-low text-on-surface font-body text-body-md rounded-sm border border-outline-variant focus:border-secondary focus:outline-none"
            >
              {snapshot.teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <ul className="flex flex-col gap-gutter-sm">
          {snapshot.accounts.map((account) => {
            const isActive = account.id === active?.id;
            const confirming = confirmId === account.id;
            return (
              <li
                key={account.id}
                className={`p-gutter-md bg-surface-container-lowest rounded-md border ${
                  isActive ? 'border-secondary' : 'border-outline-variant'
                } flex items-center justify-between gap-gutter-sm`}
              >
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-md text-on-surface truncate">{account.username}</span>
                  <span className="font-body text-body-sm text-on-surface-variant truncate">
                    {account.email}
                    {account.activeTeamName ? ` • ${account.activeTeamName}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  {isActive ? (
                    <span className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container">
                      {t.accounts.active}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => run(() => api.switchAccount(account.id))}
                      className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full border border-outline-variant hover:border-secondary cursor-pointer"
                    >
                      {t.accounts.use}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirming) {
                        setConfirmId(account.id);
                        return;
                      }
                      setConfirmId(null);
                      run(() => api.removeAccount(account.id));
                    }}
                    className={`font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full border cursor-pointer ${
                      confirming ? 'bg-error-container text-on-error-container border-error' : 'border-outline-variant hover:border-error'
                    }`}
                  >
                    {confirming ? t.accounts.confirmRemove : t.accounts.remove}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          onClick={onAddAccount}
          className="self-start inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-surface underline decoration-secondary decoration-2 underline-offset-4 hover:text-secondary cursor-pointer"
        >
          <MaterialIcon name="add" className="text-[16px]" />
          {t.accounts.add}
        </button>
      </main>
    </>
  );
}
