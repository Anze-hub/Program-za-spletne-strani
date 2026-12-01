import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold text-white">Not found</h1>
        <p className="mt-2 text-sm text-ink-300">This page or record does not exist, or it belongs to another account.</p>
        <Link href="/dashboard" className="btn-primary mt-5">Back to dashboard</Link>
      </div>
    </main>
  );
}
