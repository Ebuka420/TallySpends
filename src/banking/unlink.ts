import type { ApiRequest } from "../network";

export async function unlinkBankAccount(id: string, request: ApiRequest): Promise<void> {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) throw new Error("Select a valid linked account.");
  const response = await request(`/api/bank-accounts/${id}`, { method: "DELETE" });
  if (response.status === 429) throw new Error("Too many requests. Please wait before trying again.");
  if (response.status === 404) throw new Error("This account could not be found. Refresh your linked accounts.");
  if (response.status !== 200 && response.status !== 204) throw new Error("Unlinking was not confirmed. Refresh your accounts before retrying.");
  const data = response.data as { success?: boolean; status?: string } | null;
  if (data?.success === false || ["pending", "processing", "failed", "error"].includes(String(data?.status || "").toLowerCase())) {
    throw new Error("Unlinking was not confirmed. Refresh your accounts before retrying.");
  }
}
