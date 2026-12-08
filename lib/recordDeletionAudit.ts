import type { Prisma } from "../src/generated/prisma";
import { auditIdentity, normalizeEmail } from "./emailDeletion";

/** Publish definitive scoped deletions to the history read by /admin/deletions. */
export async function recordDeletionAudit(tx: Prisma.TransactionClient, input: {
  correo: string; clave: string; plataformaId: number | null;
  adminId: number; revision: bigint; identificadorOriginal: string;
  registros: Record<string, unknown>;
}) {
  const platform = input.plataformaId == null ? null : await tx.plataformas.findUnique({
    where: { id: input.plataformaId }, select: { id: true, nombre: true, auditarEliminaciones: true },
  });
  if (platform?.auditarEliminaciones === false) return;
  const actor = await tx.admin.findUnique({ where: { id: input.adminId }, select: { usuario: true } });
  if (!actor) throw new Error("No autorizado");
  const correo = normalizeEmail(input.correo);
  const dedupeKey = auditIdentity(correo, input.clave);
  const previous = await tx.emailDeletionAudit.findUnique({ where: { dedupeKey } });
  const stored = previous?.registros;
  const records = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  const platforms = Array.isArray(previous?.plataformas) ? [...previous.plataformas] : [];
  if (platform && !platforms.some(item => item && typeof item === "object" && !Array.isArray(item) && item.id === platform.id)) platforms.push({ id: platform.id, nombre: platform.nombre });
  const fechaEliminacion = new Date();
  const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value, (_key, item) => typeof item === "bigint" ? String(item) : item));
  const data = {
    clave: input.clave, claves: input.clave, plataformas: platforms,
    contactos: previous?.contactos ?? [], identificadorOriginal: input.identificadorOriginal,
    adminId: input.adminId, eliminadoPor: actor.usuario, fechaEliminacion, revision: input.revision,
    motivo: "Eliminación definitiva del último registro",
    registros: json({ ...records, eventos: [...(Array.isArray(records.eventos) ? records.eventos : []), {
      ...input.registros, fechaEliminacion, adminId: input.adminId, eliminadoPor: actor.usuario,
    }] }),
  };
  await tx.emailDeletionAudit.upsert({ where: { dedupeKey }, create: { correo, dedupeKey, ...data }, update: data });
}
