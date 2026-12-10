import { AppHeader } from '../components/AppHeader';
import { MaterialIcon } from '../components/MaterialIcon';
import { t } from '../i18n/pt-BR';
import type { Team } from '../lib/types';

interface TeamPickerViewProps {
  teams: Team[];
  onPick: (teamId: string) => void;
}

export function TeamPickerView({ teams, onPick }: TeamPickerViewProps) {
  return (
    <>
      <AppHeader title={t.appName} />
      <main className="flex-1 overflow-y-auto px-gutter-lg py-gutter-xl flex flex-col gap-gutter-lg">
        <section className="flex flex-col gap-gutter-sm">
          <h1 className="font-headline text-headline-lg text-on-surface">{t.teams.title}</h1>
          <p className="font-body text-body-md text-on-surface-variant">{t.teams.intro}</p>
        </section>
        <ul className="flex flex-col gap-gutter-sm">
          {teams.map((team) => (
            <li key={team.id}>
              <button
                type="button"
                onClick={() => onPick(team.id)}
                className="w-full p-gutter-md bg-surface-container-lowest rounded-md border border-outline-variant hover:border-secondary flex items-center justify-between gap-gutter-sm cursor-pointer transition-colors duration-150"
              >
                <span className="font-title text-title-md text-on-surface truncate">{team.name}</span>
                <MaterialIcon name="arrow_forward" className="text-[18px] text-on-surface-variant" />
              </button>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
