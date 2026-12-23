/**
 * Minimal zero-dependency server-side Supabase PostgREST client.
 * Reads credentials exclusively from private server env vars (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
 * Never import this file from client bundles.
 */

export interface SupabaseConfig {
  url: string;
  serviceRoleKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  const rawKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!rawUrl || !rawKey) return null;
  return {
    url: rawUrl.replace(/\/+$/, ''),
    serviceRoleKey: rawKey,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export async function supabaseRest<T>(
  pathAndQuery: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    prefer?: string;
    headers?: Record<string, string>;
  },
): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  const endpoint = `${cfg.url}/rest/v1/${pathAndQuery.replace(/^\/+/, '')}`;
  const headers: Record<string, string> = {
    apikey: cfg.serviceRoleKey,
    Authorization: `Bearer ${cfg.serviceRoleKey}`,
    Accept: 'application/json',
    ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options?.prefer ? { Prefer: options.prefer } : {}),
    ...(options?.headers ?? {}),
  };

  const res = await fetch(endpoint, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Supabase REST ${res.status} on ${pathAndQuery}: ${errText || res.statusText}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

export async function supabaseFetchAll<T>(
  table: string,
  select = '*',
  pageSize = 1000,
): Promise<T[]> {
  const results: T[] = [];
  let offset = 0;

  while (true) {
    const end = offset + pageSize - 1;
    const batch = await supabaseRest<T[]>(
      `${encodeURIComponent(table)}?select=${encodeURIComponent(select)}`,
      {
        method: 'GET',
        headers: {
          Range: `${offset}-${end}`,
          'Range-Unit': 'items',
        },
      },
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    results.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return results;
}

export async function supabaseUpsertBatched(
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
  batchSize = 100,
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    await supabaseRest<unknown>(
      `${encodeURIComponent(table)}?on_conflict=${encodeURIComponent(onConflict)}`,
      {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: chunk,
      },
    );
  }
}

export async function supabaseDeleteById(
  table: string,
  idColumn: string,
  id: string,
): Promise<void> {
  await supabaseRest<unknown>(
    `${encodeURIComponent(table)}?${encodeURIComponent(idColumn)}=eq.${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      prefer: 'return=minimal',
    },
  );
}
