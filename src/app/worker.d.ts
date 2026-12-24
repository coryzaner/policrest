declare const worker: {
  fetch(request: Request, env: Record<string, unknown>, ctx?: unknown): Promise<Response>;
  scheduled(event: unknown, env: Record<string, unknown>, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void>;
};
export default worker;
