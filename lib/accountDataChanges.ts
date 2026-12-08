"use client";

const EVENT = "account-data-deleted";
const KEY = "__account_data_revision";
const MESSAGE = "__account_data_deleted";
const invalidators = new Set<() => void>();
export type DeletedRecord = { tipo: "pantalla" | "completa"; id: string };
export type AccountDeletion = { revision: string; correos: string[]; deletedRecords?: DeletedRecord[] };
let generation = 0;
export const accountDataEpoch = () => generation;
/** A response started before a committed deletion must not repopulate a cache. */
export async function readCurrentAccountData<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const before = generation;
    const result = await read();
    if (generation === before) return result;
  }
  throw new Error("Los datos cambiaron durante la consulta. Vuelve a actualizar.");
}
export const registerAccountCache = (clear: () => void) => { invalidators.add(clear); };
/** A committed edit/renewal invalidates operational caches just like deletion. */
export function notifyAccountUpdate(broadcast = true) {
  if (typeof window === "undefined") return;
  generation++;
  invalidators.forEach(clear => clear());
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { revision: accountRevision(), correos: [] } }));
  if (broadcast) try { localStorage.setItem("__account_data_updated", String(Date.now())); } catch {}
}
export function accountRevision() { try { return localStorage.getItem(KEY) ?? "0"; } catch { return "0"; } }

export function applyAccountDeletion(change: AccountDeletion, broadcast = true) {
  if (typeof window === "undefined" || !/^\d+$/.test(change.revision)) return;
  const emails = new Set(change.correos.map(email => email.trim().toLowerCase()));
  generation++;
  invalidators.forEach(clear => clear());
  try {
    // Clear derived data, retaining credentials only in the protected audit.
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i) ?? "");
    for (const key of keys) {
      if (/pantallas.*cache|cuentas.*cache|vencid|__plat_cache|__stamp_|__pw_queue_daily_v1|__usuarios_all_cache|__cc_inv_cache|__inventario_cache|__pantallas_sum/i.test(key)) localStorage.removeItem(key);
    }
    for (const key of ["__pw_history_v2", "__pw_resolved_expirations_v1"]) {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
      for (const email of Object.keys(saved)) if (emails.has(email.trim().toLowerCase())) delete saved[email];
      localStorage.setItem(key, JSON.stringify(saved));
    }
    if (BigInt(change.revision) > BigInt(accountRevision())) localStorage.setItem(KEY, change.revision);
    if (broadcast) localStorage.setItem(MESSAGE, JSON.stringify({ ...change, nonce: Date.now() }));
  } catch { /* Refresh still happens if storage is unavailable. */ }
  window.dispatchEvent(new Event("password-changes-updated"));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: change }));
}

export function subscribeAccountDeletion(refresh: (change: AccountDeletion) => void) {
  const listener = (event: Event) => refresh((event as CustomEvent<AccountDeletion>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

export function listenAccountDeletionStorage() {
  const handler = (event: StorageEvent) => {
    if (event.key === "__account_data_updated" && event.newValue) { notifyAccountUpdate(false); return; }
    if (event.key !== MESSAGE || !event.newValue) return;
    try { applyAccountDeletion(JSON.parse(event.newValue), false); } catch { /* Invalid message. */ }
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

export async function deleteEmailsGlobally(correos: (string | null | undefined)[], motivo: string) {
  if (correos.some(email => !email?.trim())) throw new Error("No se pudo identificar el correo de todos los registros.");
  const emails = [...new Set(correos.map(email => email!.trim().toLowerCase()))];
  const preview = await fetch("/api/account-deletions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ correos: emails, motivo }) });
  const impact = await preview.json();
  if (!preview.ok) throw new Error(impact.error ?? "No se pudieron verificar las asociaciones. No se eliminó nada.");
  if (typeof impact.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(impact.fingerprint)
    || ![impact.completas, impact.compartidas, impact.pantallas, impact.inventario, impact.clientesAsociados].every(value => Number.isSafeInteger(value) && value >= 0)) throw new Error("No se pudo verificar el alcance. No se eliminó nada.");
  const confirmation = window.prompt(`ATENCIÓN: eliminación GLOBAL en todas las plataformas.\nCorreos: ${emails.join(", ")}\n\nSe eliminarán:\n${impact.completas} cuentas completas\n${impact.compartidas} cuentas compartidas\n${impact.pantallas} pantallas\n${impact.inventario} registros de inventario\n\nHay ${impact.clientesAsociados} clientes asociados. Sus registros se eliminarán sólo si no conservan otras cuentas o pantallas.\n\nPara confirmar TODO este alcance escribe ELIMINAR TODO. Para conservarlo, cancela.`, "");
  if (confirmation !== "ELIMINAR TODO") throw new Error("Eliminación cancelada. No se guardó ningún cambio.");
  const response = await fetch("/api/account-deletions", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ correos: emails, motivo, confirmado: true, confirmation: impact.fingerprint }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "No se pudo eliminar. No se guardó ningún cambio.");
  applyAccountDeletion(result);
  return result as { correos: string[]; revision: string };
}

export async function deleteExpiredAccounts(targets: { tipo: "pantalla" | "completa"; id: string }[], motivo: string, destino: "inventario" | "eliminar" | "registro" = "inventario", expected?: { correo: string; clave: string; plataformaId: number; confirmado: true }, bulkConfirmed?: true) {
  const response = await fetch("/api/cuentasvencidas/delete", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targets, motivo, destino, expected, bulkConfirmed }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "No se pudo completar la operación.");
  applyAccountDeletion(result);
  return result as { correos: string[]; revision: string; eliminated?: number; skipped?: { tipo: string; id: string; correo?: string; reason: string }[] };
}
