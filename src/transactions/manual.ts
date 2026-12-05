import type { ApiRequest } from "../network";
import { decodeTransactionFeed } from "./api";
export const manualCategories = ["Food & Dining", "Transport", "Shopping", "Bills & Utilities", "Entertainment", "Other"] as const;
export const manualMethods = ["Card", "Cash", "Transfer", "USSD"] as const;
export type ManualDraft = { amount: number; categoryId: number; paymentMethodId: number; transactionType: "Income" | "Expense"; description: string; date: string; isRecurring: boolean };
export class ManualSaveError extends Error {
  constructor(message: string, public uncertain: boolean, public createdId: number | null = null) { super(message); }
}
export function manualPayload(draft: ManualDraft) {
  if (!Number.isFinite(draft.amount) || draft.amount <= 0 || !Number.isSafeInteger(Math.round(draft.amount * 100)) || Math.abs(draft.amount * 100 - Math.round(draft.amount * 100)) > 0.00001) throw new Error("Enter a positive naira amount with at most two decimal places.");
  if (!Number.isInteger(draft.categoryId) || draft.categoryId < 1 || draft.categoryId > 6 || !Number.isInteger(draft.paymentMethodId) || draft.paymentMethodId < 1 || draft.paymentMethodId > 4) throw new Error("Choose a supported category and payment method.");
  if (!["Income", "Expense"].includes(draft.transactionType) || !Number.isFinite(Date.parse(draft.date)) || typeof draft.isRecurring !== "boolean") throw new Error("Check the transaction type and date.");
  return { accountId: 0, categoryId: draft.categoryId, vendorId: null, paymentMethodId: draft.paymentMethodId, amount: draft.amount, transactionType: draft.transactionType, description: draft.description.trim() || null, transactionDate: new Date(draft.date).toISOString(), isRecurring: draft.isRecurring };
}
export async function confirmManualTransaction(id: number, request: ApiRequest) {
  try {
    const r = await request('/api/transactions');
    if (r.status !== 200) throw new Error();
    const record = decodeTransactionFeed(r.data).find(item => item.id === String(id));
    if (!record) throw new Error();
    return record;
  } catch { throw new ManualSaveError("The entry was saved, but it hasn't been confirmed in history yet. Refresh to check; don't add it again.", true, id); }
}
export async function createManualTransaction(draft: ManualDraft, request: ApiRequest) {
  const payload = manualPayload(draft);
  let response;
  try { response = await request('/api/transactions', { method: 'POST', body: JSON.stringify(payload) }); }
  catch { throw new ManualSaveError("The save result is unknown. Check your history before adding this entry again.", true); }
  if (response.status !== 201) throw new ManualSaveError(response.status === 400 ? "The service rejected this entry. Check the details." : "The save was not confirmed. Check history before adding it again.", response.status >= 500 || response.status === 200 || response.status === 202);
  if (!Number.isSafeInteger(response.data) || Number(response.data) <= 0) throw new ManualSaveError("The service didn't return a transaction ID. Check history before adding this entry again.", true);
  return confirmManualTransaction(Number(response.data), request);
}

export function canEditManualTransaction(record: { source?: string; paymentReference?: unknown; isServerTransaction?: unknown }) {
  return record.source === 'Manual' && record.isServerTransaction === true && !record.paymentReference;
}
async function ownedManualRecord(id: string, request: ApiRequest) {
  if (!id || id.length > 128) throw new Error('Choose a valid transaction.');
  const response = await request('/api/transactions');
  if (response.status !== 200) throw new Error('Refresh your transaction history before changing this entry.');
  const record = decodeTransactionFeed(response.data).find(item => item.id === id);
  if (!record || !canEditManualTransaction(record)) throw new Error('Only your manually recorded income and expenses can be changed. Imported records and wallet ledger entries are protected.');
  return record;
}
async function mutation(request: ApiRequest, id: string, method: 'PATCH' | 'DELETE', body?: unknown) {
  let response;
  try { response = await request('/api/transactions/' + encodeURIComponent(id), { method, ...(body ? { body: JSON.stringify(body) } : {}) }); }
  catch { throw new ManualSaveError('The change result is unknown. Refresh history before trying again.', true); }
  if (![200, 204].includes(response.status)) throw new ManualSaveError(
    [400, 403, 404, 409, 422].includes(response.status) ? 'The service rejected this change. Refresh the record and check its details.' : 'The change was not confirmed. Refresh history before trying again.',
    response.status >= 500 || response.status === 202);
}
export async function updateManualTransaction(id: string, draft: ManualDraft, request: ApiRequest) {
  const { accountId: _accountId, vendorId: _vendorId, ...payload } = manualPayload(draft);
  await ownedManualRecord(id, request);
  await mutation(request, id, 'PATCH', payload);
  try {
    const response = await request('/api/transactions');
    if (response.status !== 200) throw new Error();
    const record = decodeTransactionFeed(response.data).find(item => item.id === id);
    if (!record || record.source !== 'Manual' || record.amount !== payload.amount || record.type !== (payload.transactionType === 'Income' ? 'income' : 'expense') || Date.parse(record.date) !== Date.parse(payload.transactionDate) || (record.memo || null) !== payload.description || record.isRecurring !== payload.isRecurring || !(record.category === manualCategories[draft.categoryId - 1] || draft.categoryId === 6 && record.category === "Others") || String(record.method).toLowerCase() !== manualMethods[draft.paymentMethodId - 1].toLowerCase()) throw new Error();
    return record;
  } catch { throw new ManualSaveError('The update was accepted but could not be confirmed. Refresh history before editing again.', true); }
}
export async function deleteManualTransaction(id: string, request: ApiRequest) {
  await ownedManualRecord(id, request);
  await mutation(request, id, 'DELETE');
  try {
    const response = await request('/api/transactions');
    if (response.status !== 200 || decodeTransactionFeed(response.data).some(item => item.id === id)) throw new Error();
  } catch { throw new ManualSaveError('Deletion was accepted but could not be confirmed. Refresh history before trying again.', true); }
}
