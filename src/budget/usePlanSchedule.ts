import { useEffect, useState } from 'react';
import { loadPlanSchedule } from './scheduleStorage';
import type { PlanSchedule } from './schedule';

export function usePlanSchedule(owner: string | undefined, id: string) {
  const [state, setState] = useState<{ owner?: string; id: string; value: PlanSchedule | null; error: string | null }>({ id: '', value: null, error: null });
  useEffect(() => {
    let active = true;
    if (owner) void loadPlanSchedule(owner, id).then(value => { if (active) setState({ owner, id, value, error: null }); }).catch(() => { if (active) setState({ owner, id, value: null, error: 'Your saved planning schedule could not be loaded.' }); });
    return () => { active = false; };
  }, [owner, id]);
  return state.owner === owner && state.id === id ? state : { value: null, error: null };
}
