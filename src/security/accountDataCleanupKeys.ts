const encode = encodeURIComponent;
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tutorialPages = ["home", "expenses", "budget", "analytics", "profile"];

export function accountOwnedStorageKeys(keys: readonly string[], owner: string, email = "") {
  const normalizedEmail = email.trim().toLowerCase();
  const aliases = [...new Set([owner, normalizedEmail ? `email:${normalizedEmail}` : "", normalizedEmail ? `signup:${normalizedEmail}` : ""].filter(Boolean))];
  const exact = new Set<string>();
  const historyPatterns: RegExp[] = [];
  for (const accountOwner of aliases) {
    const encoded = encode(accountOwner);
    const normalized = encode(accountOwner.trim().toLowerCase());
    [
      `ts_account_profile_v1_${encoded}`,
      `ts_planning_wallet_v2_${encoded}`,
      `ts_plan_schedules_v1_${encoded}`,
      `ts_bucket_drafts_v1_${encoded}`,
      `ts_notifications_v2_${encoded}`,
      `ts_personalization_v1_${encoded}`,
      `ts_app_tour_v1_${encoded}`,
      `ts_coach_memory_v1_${encoded}`,
      `ts_coach_history_v1_${encoded}`,
      `ts_custom_categories_${encoded}`,
      `ts_cards_v2_${encoded}`,
      `ts_wallet_payment_v1_${encoded}`,
      `ts_verify_email_pending_v1_${encoded}`,
      `ts_coach_tutorials_eligible_v1_${normalized}`,
      `ts_coach_tutorials_progress_v1_${normalized}`,
      ...tutorialPages.map(page => `ts_coach_tutorials_active_v1_${normalized}_${page}`),
    ].forEach(key => exact.add(key));
    historyPatterns.push(new RegExp(`^ts_coach_history_v1_${escapeRegex(encoded)}_(?:wallet|bank)%3A.+$`));
  }
  return keys.filter(key => exact.has(key) || historyPatterns.some(pattern => pattern.test(key)));
}
