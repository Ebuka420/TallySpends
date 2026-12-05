import { useEffect, useState } from "react";
import { useApi } from "../useApi";
import { walletApi } from "./api";

export function useAccountName(bankCode: string, accountNumber: string) {
  const api = useApi();
  const key = JSON.stringify([api.owner, bankCode, accountNumber]);
  const valid = !!api.owner && /^\d+$/.test(bankCode) && /^\d{10}$/.test(accountNumber);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: "", name: null as string | null, error: null as string | null, loading: false });
  useEffect(() => {
    let active = true;
    if (!valid) return;
    setResult({ key, name: null, error: null, loading: true });
    const timer = setTimeout(() => {
      void api.run(request => walletApi.resolveAccount(bankCode, accountNumber, request)).then(value => {
        if (active) setResult({ key, name: value.accountName, error: null, loading: false });
      }).catch(error => {
        if (active) setResult({ key, name: null, error: error instanceof Error ? error.message : "Couldn't look up this account. Please retry.", loading: false });
      });
    }, 450);
    return () => { active = false; clearTimeout(timer); api.cancel(); };
  }, [key, valid, bankCode, accountNumber, attempt, api.run, api.cancel]);
  return { name: valid && result.key === key ? result.name : null,
    error: valid && result.key === key ? result.error : null,
    loading: valid && (result.key !== key || result.loading), retry: () => setAttempt(value => value + 1) };
}
