import { useEffect, useState } from 'react';
import { api, onSnapshot } from '../lib/api';
import type { Snapshot } from '../lib/types';

export function useSnapshot(): Snapshot | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;
    onSnapshot((s) => {
      if (alive) setSnapshot(s);
    }).then((fn) => {
      if (alive) unlisten = fn;
      else fn();
    });
    api
      .getSnapshot()
      .then((s) => {
        if (alive) setSnapshot(s);
      })
      .catch((e) => console.error('get_snapshot', e));
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  return snapshot;
}
