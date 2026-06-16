import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Voice Reception Platform — AI Phone Reception for Home-Service Businesses',
  description:
    'AI-assisted phone reception for local home-service businesses (HVAC, plumbing). Answers calls, schedules appointments, and sends SMS confirmations and reminders.',
};

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-12 px-6 py-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-bold tracking-tight">Voice Reception Platform</h1>
        <p className="text-lg text-gray-600">
          AI-assisted phone reception for local home-service businesses — heating, ventilation,
          air-conditioning, and plumbing companies.
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold text-gray-900">What we do</h2>
        <p className="text-gray-700">
          When a customer calls a participating business, our system answers the phone, verifies the
          service area, captures the request, and schedules a service appointment. After booking, we
          send appointment confirmations and reminders by SMS so customers never miss their visit.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold text-gray-900">SMS messaging program</h2>
        <p className="text-gray-700">
          We send transactional text messages only — appointment confirmations, reminders, and
          service follow-ups related to a request the customer made by phone. We do not send
          marketing messages. Consent is collected verbally during the call, message and data rates
          may apply, and recipients can reply <strong>STOP</strong> at any time to opt out or{' '}
          <strong>HELP</strong> for assistance.
        </p>
        <Link href="/sms-policy" className="font-semibold text-blue-600 hover:text-blue-700">
          Read our SMS Terms &amp; Privacy Policy →
        </Link>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold text-gray-900">Business owners</h2>
        <p className="text-gray-700">
          Participating businesses manage leads, appointments, and call transcripts from the admin
          dashboard.
        </p>
        <Link
          href="/admin"
          className="w-fit rounded-md bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Go to Admin
        </Link>
      </section>

      <footer className="mt-auto border-t border-gray-200 pt-6 text-sm text-gray-500">
        <p>
          Questions about our messaging program?{' '}
          <Link href="/sms-policy" className="text-blue-600 hover:text-blue-700">
            SMS Terms &amp; Privacy
          </Link>
        </p>
      </footer>
    </main>
  );
}
