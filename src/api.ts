export const STAGING_API_URL = "https://tallyspendapi-staging.up.railway.app";
export const PRODUCTION_API_URL = "https://tallyspendapi-production.up.railway.app";

function resolveApiUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!envUrl) {
    throw new Error("EXPO_PUBLIC_API_URL is required; silent environment fallback is disabled.");
  }
  const normalized = envUrl.replace(/\/+$/, "");
  if (normalized !== STAGING_API_URL && normalized !== PRODUCTION_API_URL) {
    throw new Error("API_URL must use either the approved staging or production host.");
  }
  return normalized;
}

export const API_URL = resolveApiUrl();

export function getEnvironment(): "production" | "staging" | "development" {
  if (API_URL.includes("staging")) return "staging";
  if (API_URL.includes("production")) return "production";
  return "development";
}
