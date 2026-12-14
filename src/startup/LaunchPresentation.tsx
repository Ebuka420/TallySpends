import { createContext, useContext } from "react";

export type LaunchMarkTarget = { x: number; y: number; size: number };
/** Presentation only: does not grant access or postpone security initialization. */
export const LaunchPresentation = createContext<{
  revealed: boolean;
  landing?: boolean;
  onMarkLayout?: (target: LaunchMarkTarget) => void;
}>({ revealed: true });
export const useLaunchPresentation = () => useContext(LaunchPresentation);
