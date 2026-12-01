'use client';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card mx-auto mt-16 max-w-lg p-8 text-center">
      <h2 className="text-lg font-semibold text-white">Something went wrong</h2>
      <p className="mt-2 text-sm text-ink-300">The error was logged on the server{error.digest ? ` (reference ${error.digest})` : ''}.</p>
      <button className="btn-primary mt-5" onClick={reset}>Try again</button>
    </div>
  );
}
