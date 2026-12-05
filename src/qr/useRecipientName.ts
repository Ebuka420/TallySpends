import { useEffect, useState } from "react";
import { useApi } from "../useApi";
import { qrApi } from "./api";
import type { PaymentIdentity } from "./model";

export function useRecipientName(value: string, enabled: boolean) {
  const api = useApi();
  const username = value.trim().replace(/^@/, "");
  const isPaymentId = /^TSP[A-Z0-9]{8}$/i.test(username.replace(/[\s-]/g, ""));
  const valid = enabled && !!api.owner && (isPaymentId || /^[A-Za-z0-9_]{6,64}$/.test(username));
  const key = JSON.stringify([api.owner, username, enabled]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: "", recipient: null as PaymentIdentity | null, error: "", loading: false });
  useEffect(() => {
    if (!valid) return;
    let active = true;
    setResult({ key, recipient: null, error: "", loading: true });
    const timer = setTimeout(() => {
      void api.run(async request => {
        const lookup = async (path: string) => {
          const response = await request(path);
          if (response.status !== 200) throw new Error(response.status === 404 ? "No user was found with those details. Check the TallyTag or payment ID."
            : response.status === 429 ? "Too many requests. Please wait before trying again."
            : response.status === 409 ? "That username matches multiple accounts. Ask for their payment ID."
            : "Couldn't look up this recipient. Please try again later.");
          return response.data;
        };
        return isPaymentId ? qrApi.recipient(username, lookup) : qrApi.byTag(username, lookup);
      })
        .then(recipient => { if (active) setResult({ key, recipient, error: "", loading: false }); })
        .catch(error => { if (active) setResult({ key, recipient: null, error: error instanceof Error ? error.message : "Couldn't look up this recipient. Please retry.", loading: false }); });
    }, 600);
    return () => { active = false; clearTimeout(timer); api.cancel(); };
  }, [valid, key, username, isPaymentId, attempt, api.run, api.cancel]);
  return {
    recipient: valid && result.key === key ? result.recipient : null,
    error: valid && result.key === key ? result.error : "",
    loading: valid && (result.key !== key || result.loading),
    retry: () => setAttempt(value => value + 1),
  };
}
