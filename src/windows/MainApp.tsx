import { useCallback, useState } from 'react';
import { Banner } from '../components/Banner';
import { UpdateBanner } from '../components/UpdateBanner';
import { useSnapshot } from '../hooks/useSnapshot';
import { t } from '../i18n/pt-BR';
import { api } from '../lib/api';
import type { Runner } from '../lib/types';
import { AccountsView } from '../views/AccountsView';
import { LoginView } from '../views/LoginView';
import { SettingsView } from '../views/SettingsView';
import { TasksView } from '../views/TasksView';
import { TeamPickerView } from '../views/TeamPickerView';

type View = 'tasks' | 'accounts' | 'settings' | 'add-account';

export default function MainApp() {
  const snapshot = useSnapshot();
  const [view, setView] = useState<View>('tasks');
  const [error, setError] = useState<string | null>(null);

  const run: Runner = useCallback(async (fn) => {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }, []);

  let content;
  if (!snapshot) {
    content = <p className="m-auto font-body text-body-md text-on-surface-variant">{t.loading}</p>;
  } else if (!snapshot.activeAccount || view === 'add-account') {
    content = (
      <LoginView
        onBack={snapshot.activeAccount ? () => setView('accounts') : undefined}
        onSubmit={async (token) => {
          await api.loginWithToken(token);
          setView('tasks');
        }}
      />
    );
  } else if (!snapshot.activeAccount.activeTeamId) {
    content = <TeamPickerView teams={snapshot.teams} onPick={(id) => run(() => api.selectTeam(id))} />;
  } else if (view === 'accounts') {
    content = (
      <AccountsView
        snapshot={snapshot}
        run={run}
        onBack={() => setView('tasks')}
        onAddAccount={() => setView('add-account')}
      />
    );
  } else if (view === 'settings') {
    content = <SettingsView snapshot={snapshot} run={run} onBack={() => setView('tasks')} />;
  } else {
    content = (
      <TasksView
        snapshot={snapshot}
        run={run}
        onOpenSettings={() => setView('settings')}
        onOpenAccounts={() => setView('accounts')}
      />
    );
  }

  return (
    <div className="h-screen w-full bg-surface text-on-surface flex flex-col overflow-hidden">
      <UpdateBanner />
      {snapshot?.activeAccount && snapshot.online && snapshot.lastError && (
        <Banner tone="error" icon="sync_problem" message={snapshot.lastError} />
      )}
      {error && <Banner tone="error" icon="error" message={error} onClose={() => setError(null)} />}
      {content}
    </div>
  );
}
