export interface TrustSnapshot {
  monitoring?: { sources: string[]; passing: number; total?: number; checkedAt?: string } | null;
  domains?: { name: string; controls: { title: string; monitored?: boolean }[] }[];
  [key: string]: unknown;
}

/** Public Trust Center JSON: drop total check counts so failures cannot be inferred. */
export function sanitizePublicTrustSnapshot(snapshot: TrustSnapshot, showMonitoring = true): TrustSnapshot {
  const next = structuredClone(snapshot);
  if (next.monitoring) {
    const { total: _total, ...rest } = next.monitoring;
    void _total;
    next.monitoring = showMonitoring ? { ...rest, passing: rest.passing } : null;
  }
  return next;
}
