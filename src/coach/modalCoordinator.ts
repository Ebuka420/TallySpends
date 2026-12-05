import { useSyncExternalStore } from "react";

let coachModalOpen = false;
const listeners = new Set<() => void>();

export function getCoachModalOpen() {
  return coachModalOpen;
}

export function subscribeCoachModal(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setCoachModalOpen(open: boolean) {
  if (coachModalOpen === open) return;
  coachModalOpen = open;
  listeners.forEach(listener => listener());
}

export function useCoachModalOpen() {
  return useSyncExternalStore(subscribeCoachModal, getCoachModalOpen, getCoachModalOpen);
}
