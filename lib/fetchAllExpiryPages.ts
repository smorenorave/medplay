/** Exhaust the cursor, never silently truncate expired records at a page cap. */
export async function fetchAllExpiryPages(baseUrl: string): Promise<any[]> {
  const rows = new Map<string, any>();
  const cursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const response: Response = await fetch(`${baseUrl}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`GET ${baseUrl} -> ${response.status}`);
    const json: any = await response.json();
    const items = json.items ?? json.data ?? (Array.isArray(json) ? json : []);
    for (const row of items) rows.set(String(row.id), row);
    const next: unknown = json.nextCursor ?? json.next_page_token ?? json.nextPageToken ?? null;
    cursor = next == null ? null : String(next);
    if (cursor !== null) {
      if (cursors.has(cursor) || !items.length) throw new Error("La paginación no avanzó. Actualiza el listado.");
      cursors.add(cursor);
    }
  } while (cursor !== null);
  return [...rows.values()];
}
