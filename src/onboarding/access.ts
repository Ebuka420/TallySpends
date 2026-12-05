import type { ApiRequest } from "../network";
import type { Personalization, SetupStage } from "./personalization";

export function onboardingRoute(progress: Personalization, saved: boolean): string | null {
  if (!saved || progress.completed) return null;
  return `/onboarding/${progress.stage satisfies SetupStage}`;
}

export function authenticatedLanding(progress: Personalization, saved: boolean) {
  return onboardingRoute(progress, saved) || "/(tabs)";
}

export function authenticatedNavigationTarget(input: {
  authenticated: boolean;
  hasSession: boolean;
  unlocked: boolean;
  setupLoading: boolean;
  setupIncomplete: boolean;
  emailVerified: boolean;
  stage: SetupStage;
  topLevelGroup: string;
}): string | null {
  if (input.setupLoading) return null;
  if (!input.authenticated) {
    if (!input.hasSession || !input.setupIncomplete) return null;
    if (!input.emailVerified) return input.topLevelGroup === "verify-email" ? null : "/verify-email";
    return input.topLevelGroup === "onboarding" ? null : `/onboarding/${input.stage}`;
  }
  if (!input.unlocked) return null;
  if (input.setupIncomplete) {
    if (!input.emailVerified) return input.topLevelGroup === "verify-email" ? null : "/verify-email";
    return input.topLevelGroup === "onboarding" ? null : `/onboarding/${input.stage}`;
  }
  return input.topLevelGroup === "unlock" || input.topLevelGroup === "onboarding" ? "/(tabs)" : null;
}

export function onboardingIndexTarget(setupReady: boolean, setupIncomplete: boolean, stage: SetupStage) {
  return setupReady && setupIncomplete ? `/onboarding/${stage}` : null;
}

export function canAccessOnboardingStage(requested: string, current: SetupStage, setupReady: boolean) {
  return setupReady && requested === current;
}

export function canAccessOnboarding(input: {
  authenticated: boolean;
  hasSession: boolean;
  incomplete: boolean;
  unlocked: boolean;
  emailVerified: boolean;
}) {
  return input.hasSession && input.incomplete && input.emailVerified && (!input.authenticated || input.unlocked);
}

export function canAccessEmailVerification(input: {
  authenticated: boolean;
  hasSession: boolean;
  incomplete: boolean;
  unlocked: boolean;
}) {
  return input.hasSession && (input.authenticated ? input.unlocked : input.incomplete);
}

export function shouldResumeIncompleteSetupBeforePin(input: {
  incomplete: boolean;
  hasPin: boolean;
}) {
  return input.incomplete && !input.hasPin;
}

export async function confirmOnboardingSession(owner: string, currentOwner: () => string | null, request: ApiRequest) {
  if (!owner || currentOwner() !== owner) throw new Error("Your account changed. Sign in again to continue setup.");
  const response = await request("/api/users/me");
  if (response.status !== 200) throw new Error(response.status === 401 ? "Your session expired. Sign in again to continue setup." : "Couldn't confirm your session. Please try again.");
  if (currentOwner() !== owner) throw new Error("Your account changed. Sign in again to continue setup.");
}
