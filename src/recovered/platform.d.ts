export interface RecoveredWorker {
  fetch(request: Request, env: Record<string, unknown>, ctx?: unknown): Promise<Response>;
  scheduled(
    event: unknown,
    env: Record<string, unknown>,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<void>;
}

declare const worker: RecoveredWorker;
export default worker;
