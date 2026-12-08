import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const [revision, aggregate] = await Promise.all([
      prisma.accountDataRevision.findUnique({ where: { id: 1 }, select: { revision: true } }),
      prisma.cuentascompletas.aggregate({ _count: { id: true }, _max: { updatedAt: true } }),
    ]);
    const stamp = `${revision?.revision ?? 0n}:${aggregate._count.id}:${aggregate._max.updatedAt?.getTime() ?? 0}`;
    return NextResponse.json({ stamp }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "No se pudo verificar la revisión de cuentas." }, { status: 503 });
  }
}
