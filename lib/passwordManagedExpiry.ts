import { todayYMDBogota } from "./bogotaDate";
import { isExpiredAssignment } from "./expiredAccountSafety";

/** A password change covers only assignments expired on its Colombian date. */
export function isPasswordManagedExpiry(row: {
  fecha_vencimiento?: Date | string | null;
  passwordManagedAt?: Date | string | null;
}): boolean {
  if (!row.passwordManagedAt) return false;
  const changedAt = new Date(row.passwordManagedAt);
  return Number.isFinite(changedAt.getTime()) &&
    isExpiredAssignment(row, todayYMDBogota(changedAt));
}
