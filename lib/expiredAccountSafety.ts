import { isCivilDate, todayYMDBogota } from "./bogotaDate";
export const ACTIVE_ACCOUNT_WARNING = "No se puede eliminar esta cuenta porque tiene usuarios activos asociados. Debes verificar y resolver estas asignaciones antes de continuar.";
export class AccountSafetyError extends Error { constructor(message: string) { super(message); this.name = "AccountSafetyError"; } }
type Assignment = { fecha_vencimiento?: Date | string | null };
export function expirationYMD(row: Assignment): string | null {
  const value = row.fecha_vencimiento;
  const ymd = value instanceof Date
    ? (Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : "")
    : (typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value) ? value.slice(0, 10) : "");
  return isCivilDate(ymd) ? ymd : null;
}
export function hasActiveAssignment(row: Assignment) {
  const expiry = expirationYMD(row);
  return expiry === null || expiry > todayYMDBogota();
}
export type ConfirmedAccount = { correo: string; clave: string; plataformaId: number; confirmado: true };

/** Expiration is determined only by the civil date, never a saved status. */
export function isExpiredAssignment(row: Assignment, today = todayYMDBogota()): boolean {
  const expiry = expirationYMD(row);
  return expiry !== null && expiry <= today;
}
export function expiryQueryWhere(through: string) {
  return { fecha_vencimiento: { lte: new Date(through + "T00:00:00.000Z") } };
}
