import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useApi } from "../useApi";
import type { WalletAccount } from "./api";
import {
    isKycIdentityConflict,
    kycApi,
    kycErrorMessage,
    KycServiceError,
    type KycErrorCode,
    type KycNextStep,
    type KycSessionResponse,
    type KycStatusResponse,
    type SubmitKycRequest,
} from "./kyc";
import { logKycDiagnostic } from "./kycDiagnostics";

const POLLING_INTERVAL_MS = 5000;
const MAX_POLLING_ATTEMPTS = 24; // 2 minutes maximum

export type UseKycReturn = {
  status: KycStatusResponse | null;
  nextStep: KycNextStep | null;
  account: WalletAccount | null;
  session: KycSessionResponse | null;
  loading: boolean;
  submitting: boolean;
  polling: boolean;
  error: string | null;
  errorCode: KycErrorCode | null;
  clearError: () => void;
  refreshStatus: () => Promise<KycStatusResponse | null>;
  startIdentitySession: () => Promise<KycSessionResponse | null>;
  startStatusPolling: () => void;
  onWidgetDismissed: () => Promise<KycStatusResponse | null>;
  onWidgetProgressed: () => void;
  submitDetails: (data: SubmitKycRequest) => Promise<boolean>;
  cancelPolling: () => void;
};

export function useKyc(
  onAccountReady?: (account: WalletAccount) => void,
): UseKycReturn {
  const { owner, run } = useApi();
  const [status, setStatus] = useState<KycStatusResponse | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [session, setSession] = useState<KycSessionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<KycErrorCode | null>(null);

  const mounted = useRef(true);
  const ownerRef = useRef(owner);
  const focused = useRef(false);
  const pollGeneration = useRef(0);
  const submitLock = useRef(false);
  const pollingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollingAttempts = useRef(0);
  const activeSessionRef = useRef(false);
  const identityConflictRef = useRef(false);

  // Clear polling on unmount
  const stopPolling = useCallback(() => {
    pollGeneration.current++;
    if (pollingTimer.current) {
      clearTimeout(pollingTimer.current);
      pollingTimer.current = null;
    }
    pollingAttempts.current = 0;
    if (mounted.current) setPolling(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  const isCurrentOwner = useCallback(() => {
    return mounted.current && !!owner && ownerRef.current === owner;
  }, [owner]);

  const clearError = useCallback(() => {
    if (identityConflictRef.current || isKycIdentityConflict(errorCode)) return;
    setError(null);
    setErrorCode(null);
  }, [errorCode]);

  const loadAccount = useCallback(async () => {
    if (!owner || !isCurrentOwner()) return null;
    try {
      const acc = await run((request) => kycApi.getAccount(request));
      if (mounted.current && isCurrentOwner()) {
        setAccount(acc);
        if (acc) onAccountReady?.(acc);
      }
      return acc;
    } catch (err) {
      if (mounted.current && isCurrentOwner()) {
        const msg =
          err instanceof Error
            ? err.message
            : "Couldn't load wallet account details.";
        const code =
          err instanceof KycServiceError ? err.code : "unknown_error";
        setError(msg);
        setErrorCode(code);
      }
      return null;
    }
  }, [owner, run, isCurrentOwner, onAccountReady]);

  const checkStatusOnce =
    useCallback(async (): Promise<KycStatusResponse | null> => {
      if (!owner || !isCurrentOwner()) return null;
      try {
        const res = await run((request) => kycApi.getStatus(request));
        if (mounted.current && isCurrentOwner()) {
          setStatus(res);
          // Clear activeSessionRef when backend transitions away from verify_identity
          if (res.nextStep !== "verify_identity" && activeSessionRef.current) {
            activeSessionRef.current = false;
          }
          if (res.identityConflictResolved || res.nextStep === "done")
            identityConflictRef.current = false;
          if (!identityConflictRef.current) {
            setError(null);
            setErrorCode(null);
          }
          if (res.nextStep === "done") {
            await loadAccount();
          }
        }
        return res;
      } catch (err) {
        if (
          mounted.current &&
          isCurrentOwner() &&
          !identityConflictRef.current
        ) {
          const msg =
            err instanceof Error ? err.message : "Failed to load KYC status.";
          const code =
            err instanceof KycServiceError ? err.code : "unknown_error";
          logKycDiagnostic("status_check_failed", {
            endpoint: "/api/wallet/kyc",
            httpStatus: err instanceof KycServiceError ? err.status : undefined,
            errorCode: code,
          });
          setError(msg);
          setErrorCode(code);
        }
        return null;
      }
    }, [owner, run, isCurrentOwner, loadAccount]);

  const pollUntilTransition = useCallback(
    (expectedStep: KycNextStep) => {
      stopPolling();
      if (
        !owner ||
        !isCurrentOwner() ||
        !focused.current ||
        AppState.currentState !== "active"
      )
        return;
      const generation = pollGeneration.current;

      setPolling(true);
      pollingAttempts.current = 0;
      logKycDiagnostic("poll_started", { nextStep: expectedStep });

      const tick = async () => {
        if (generation !== pollGeneration.current || !focused.current) return;
        pollingTimer.current = null;
        if (
          !mounted.current ||
          !isCurrentOwner() ||
          AppState.currentState !== "active"
        ) {
          stopPolling();
          return;
        }

        pollingAttempts.current += 1;
        logKycDiagnostic("poll_attempt", {
          nextStep: expectedStep,
          attempt: pollingAttempts.current,
        });
        const latestStatus = await checkStatusOnce();
        if (generation !== pollGeneration.current || !focused.current) return;
        if (!latestStatus) {
          if (pollingAttempts.current >= MAX_POLLING_ATTEMPTS) {
            logKycDiagnostic("poll_timeout", {
              nextStep: expectedStep,
              attempt: pollingAttempts.current,
              errorCode: "status_check_timeout",
            });
            stopPolling();
            if (mounted.current) {
              setError(kycErrorMessage("status_check_timeout"));
              setErrorCode("status_check_timeout");
            }
          } else if (mounted.current && isCurrentOwner()) {
            logKycDiagnostic("poll_retry_after_read_error", {
              nextStep: expectedStep,
              attempt: pollingAttempts.current,
            });
            pollingTimer.current = setTimeout(tick, POLLING_INTERVAL_MS);
          }
          return;
        }
        if (latestStatus.nextStep !== expectedStep) {
          logKycDiagnostic("stage_transition", {
            nextStep: latestStatus.nextStep,
            attempt: pollingAttempts.current,
          });
          stopPolling();
          return;
        }

        if (pollingAttempts.current >= MAX_POLLING_ATTEMPTS) {
          logKycDiagnostic("poll_timeout", {
            nextStep: expectedStep,
            attempt: pollingAttempts.current,
            errorCode: "status_check_timeout",
          });
          stopPolling();
          if (mounted.current) {
            setError(kycErrorMessage("status_check_timeout"));
            setErrorCode("status_check_timeout");
          }
          return;
        }

        if (mounted.current && isCurrentOwner()) {
          pollingTimer.current = setTimeout(tick, POLLING_INTERVAL_MS);
        }
      };

      // Start first poll quickly (100ms) for fast widget closure after submission
      pollingTimer.current = setTimeout(tick, 100);
    },
    [owner, checkStatusOnce, isCurrentOwner, stopPolling],
  );

  const pollAccountOpening = useCallback(() => {
    pollUntilTransition("opening_account");
  }, [pollUntilTransition]);

  const startStatusPolling = useCallback(() => {
    pollUntilTransition("verify_identity");
  }, [pollUntilTransition]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") stopPolling();
      else if (focused.current && !pollingTimer.current) {
        if (status?.nextStep === "opening_account") pollAccountOpening();
        else if (
          activeSessionRef.current &&
          status?.nextStep === "verify_identity"
        )
          startStatusPolling();
      }
    });
    return () => subscription.remove();
  }, [pollAccountOpening, startStatusPolling, status?.nextStep, stopPolling]);

  // Initial status load on focus
  useFocusEffect(
    useCallback(() => {
      let active = true;
      focused.current = true;
      if (!owner || !isCurrentOwner()) return;

      setLoading(true);
      void checkStatusOnce().then((res) => {
        if (!active || !mounted.current) return;
        setLoading(false);
        if (res?.nextStep === "opening_account") {
          pollAccountOpening();
        }
      });

      return () => {
        active = false;
        focused.current = false;
        stopPolling();
      };
    }, [
      owner,
      checkStatusOnce,
      isCurrentOwner,
      pollAccountOpening,
      stopPolling,
    ]),
  );

  const refreshStatus =
    useCallback(async (): Promise<KycStatusResponse | null> => {
      if (!owner || !isCurrentOwner()) return null;
      setLoading(true);
      if (!identityConflictRef.current) {
        setError(null);
        setErrorCode(null);
      }
      try {
        const res = await checkStatusOnce();
        if (res?.nextStep === "opening_account") {
          pollAccountOpening();
        }
        return res;
      } finally {
        if (mounted.current) setLoading(false);
      }
    }, [owner, checkStatusOnce, isCurrentOwner, pollAccountOpening]);

  const startIdentitySession =
    useCallback(async (): Promise<KycSessionResponse | null> => {
      // Block session creation if:
      // 1. No owner or wrong owner
      // 2. Session already active (activeSessionRef protection)
      // 3. Backend is not at verify_identity stage
      if (!owner || !isCurrentOwner() || activeSessionRef.current) return null;
      if (status && status.nextStep !== "verify_identity") return null;

      activeSessionRef.current = true;
      setLoading(true);
      setError(null);
      setErrorCode(null);
      logKycDiagnostic("session_start_requested", {
        endpoint: "/api/wallet/kyc/session",
      });
      try {
        const sess = await run((request) => kycApi.createSession(request));
        if (!mounted.current || !isCurrentOwner()) return null;
        setSession(sess);
        logKycDiagnostic("session_ready", {
          endpoint: "/api/wallet/kyc/session",
        });
        return sess;
      } catch (err) {
        if (mounted.current && isCurrentOwner()) {
          activeSessionRef.current = false;
          const msg =
            err instanceof Error
              ? err.message
              : "Failed to start identity verification.";
          const code =
            err instanceof KycServiceError ? err.code : "unknown_error";
          logKycDiagnostic("session_start_failed", {
            endpoint: "/api/wallet/kyc/session",
            httpStatus: err instanceof KycServiceError ? err.status : undefined,
            errorCode: code,
          });
          setError(msg);
          setErrorCode(code);
        }
        return null;
      } finally {
        if (mounted.current && isCurrentOwner()) setLoading(false);
      }
    }, [owner, run, isCurrentOwner, status]);

  // CRITICAL SECURITY RULE:
  // Never treat the widget's success callback as authoritative.
  // When widget is dismissed/closed, always recheck GET /api/wallet/kyc directly from backend.
  const onWidgetDismissed = useCallback(async () => {
    if (!isCurrentOwner()) return null;
    logKycDiagnostic("widget_dismissed");
    stopPolling();
    setSession(null);
    // Keep activeSessionRef true until backend confirms transition away from verify_identity
    // to prevent creating duplicate sessions while verification is pending.
    // If status fetch fails (null/undefined), keep the lock - better to require manual retry
    // than to allow duplicate session creation.
    const latestStatus = await refreshStatus();
    if (latestStatus && latestStatus.nextStep !== "verify_identity") {
      activeSessionRef.current = false;
    }
    // If latestStatus is null (network error), activeSessionRef stays true
    return latestStatus;
  }, [isCurrentOwner, refreshStatus, stopPolling]);

  const onWidgetProgressed = useCallback(() => {
    logKycDiagnostic("widget_session_stopped", {
      nextStep: status?.nextStep || undefined,
    });
    if (status?.nextStep === "opening_account") pollAccountOpening();
    else stopPolling();
    setSession(null);
    // Keep activeSessionRef true until backend confirms transition away from verify_identity.
    // Only clear if status is defined AND not verify_identity.
    // If status is null/undefined, keep the lock.
    if (status && status.nextStep !== "verify_identity") {
      activeSessionRef.current = false;
    }
  }, [status?.nextStep, stopPolling, pollAccountOpening]);

  const submitDetails = useCallback(
    async (data: SubmitKycRequest): Promise<boolean> => {
      if (
        !owner ||
        !isCurrentOwner() ||
        submitLock.current ||
        identityConflictRef.current
      )
        return false;
      submitLock.current = true;
      setSubmitting(true);
      setError(null);
      setErrorCode(null);

      try {
        const result = await run((request) =>
          kycApi.submitDetails(data, request),
        );
        if (!isCurrentOwner()) return false;
        if (mounted.current && isCurrentOwner()) {
          setStatus((prev) => ({
            nextStep: result.nextStep,
            status: result.status,
            verifiedFirstName: prev?.verifiedFirstName || null,
            verifiedLastName: prev?.verifiedLastName || null,
            email: prev?.email || null,
            phoneNumber: prev?.phoneNumber || null,
            needsPhone: prev?.needsPhone,
            message: result.message || null,
            identityConflictResolved: false,
          }));

          if (result.nextStep === "opening_account") {
            pollAccountOpening();
          } else if (result.nextStep === "done") {
            await loadAccount();
          }
        }
        return true;
      } catch (err) {
        if (mounted.current && isCurrentOwner()) {
          const msg =
            err instanceof Error
              ? err.message
              : "Failed to submit KYC details.";
          const code =
            err instanceof KycServiceError ? err.code : "unknown_error";
          if (isKycIdentityConflict(code)) identityConflictRef.current = true;
          setError(msg);
          setErrorCode(code);
        }
        return false;
      } finally {
        submitLock.current = false;
        if (isCurrentOwner()) setSubmitting(false);
      }
    },
    [owner, run, isCurrentOwner, loadAccount, pollAccountOpening],
  );

  return {
    status,
    nextStep: status?.nextStep || null,
    account,
    session,
    loading,
    submitting,
    polling,
    error,
    errorCode,
    clearError,
    refreshStatus,
    startIdentitySession,
    startStatusPolling,
    onWidgetDismissed,
    onWidgetProgressed,
    submitDetails,
    cancelPolling: stopPolling,
  };
}
