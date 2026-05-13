import Link from 'next/link';

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-24">
      <h1 className="text-4xl font-bold tracking-tight">Voice Reception Platform</h1>
      <p className="text-gray-500">AI voice reception for local service businesses</p>
      <Link
        href="/admin"
        className="rounded-md bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
      >
        Go to Admin
      </Link>
    </main>
  );
}
