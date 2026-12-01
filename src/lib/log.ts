/** Structured server-side error logging. Never logs secrets or request bodies. */
export function logError(scope: string, err: unknown, extra?: Record<string, unknown>) {
  const e = err instanceof Error ? { message: err.message, stack: err.stack?.split('\n').slice(0, 6).join('\n') } : { message: String(err) };
  console.error(JSON.stringify({ level: 'error', scope, time: new Date().toISOString(), ...e, ...extra }));
}

export function logInfo(scope: string, message: string, extra?: Record<string, unknown>) {
  console.log(JSON.stringify({ level: 'info', scope, time: new Date().toISOString(), message, ...extra }));
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
