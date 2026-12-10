import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16 space-y-4">
      <h1 className="text-2xl">This page doesn&apos;t exist</h1>
      <p className="text-sm text-slate-300">The link may be old, or mistyped.</p>
      <Link href="/" className="text-ice underline">
        Go to the dashboard
      </Link>
    </main>
  );
}
