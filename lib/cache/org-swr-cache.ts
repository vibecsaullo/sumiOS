const orgSwrStore = new Map<string, { data: any; ts: number }>();

function makeKey(orgId: string, scope: string) {
  return `${orgId}:${scope}`;
}

export function getOrgSwrCache<T>(orgId: string | null | undefined, scope: string): T | null {
  if (!orgId) return null;
  const entry = orgSwrStore.get(makeKey(orgId, scope));
  return entry ? (entry.data as T) : null;
}

export function setOrgSwrCache<T>(orgId: string | null | undefined, scope: string, data: T): void {
  if (!orgId) return;
  orgSwrStore.set(makeKey(orgId, scope), { data, ts: Date.now() });
}

export function clearOrgSwrCache(orgId?: string | null): void {
  if (!orgId) {
    orgSwrStore.clear();
    return;
  }
  const prefix = `${orgId}:`;
  for (const key of Array.from(orgSwrStore.keys())) {
    if (key.startsWith(prefix)) orgSwrStore.delete(key);
  }
}
