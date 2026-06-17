import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Voice Reception Platform — AI Phone Reception for Home-Service Businesses',
  description:
    'AI-assisted phone reception for local home-service businesses (HVAC, plumbing). Answers calls, schedules appointments, and sends SMS confirmations and reminders.',
};

const features = [
  {
    title: 'Answers every call',
    body: 'A natural-sounding AI receptionist picks up instantly, day or night, so customers never reach an empty voicemail.',
  },
  {
    title: 'Books the appointment',
    body: 'It verifies the service area, captures the request, checks live availability, and schedules the visit during the call.',
  },
  {
    title: 'Confirms by text',
    body: 'After booking, the customer receives an SMS confirmation and reminders — with their verbal consent — so no one misses a visit.',
  },
];

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      {/* Top navigation */}
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-sm font-bold text-white">
              V
            </span>
            Voice Reception Platform
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-gray-600 sm:flex">
            <a href="#how-it-works" className="hover:text-gray-900">
              How it works
            </a>
            <a href="#sms-program" className="hover:text-gray-900">
              SMS program
            </a>
            <a href="#contact" className="hover:text-gray-900">
              Contact
            </a>
            <Link
              href="/admin"
              className="rounded-md bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
            >
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-gray-100 bg-gradient-to-b from-blue-50 to-white">
          <div className="mx-auto max-w-5xl px-6 py-20 text-center">
            <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
              AI phone reception for home-service businesses
            </span>
            <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
              Never miss another service call.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-gray-600">
              Voice Reception Platform answers the phone for HVAC and plumbing companies, schedules
              appointments in real time, and sends SMS confirmations and reminders — so every caller
              becomes a booked job.
            </p>
            <div className="mt-8 flex items-center justify-center gap-3">
              <Link
                href="/admin"
                className="rounded-md bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
              >
                Business sign in
              </Link>
              <a
                href="#how-it-works"
                className="rounded-md border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
              >
                See how it works
              </a>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-5xl px-6 py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight">How it works</h2>
            <p className="mt-3 text-gray-600">
              From the first ring to a confirmed appointment, the whole intake runs automatically.
            </p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-3">
            {features.map((f, i) => (
              <div
                key={f.title}
                className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
                  {i + 1}
                </div>
                <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SMS messaging program — required disclosures */}
        <section id="sms-program" className="border-y border-gray-100 bg-gray-50">
          <div className="mx-auto max-w-3xl px-6 py-20">
            <h2 className="text-3xl font-bold tracking-tight">SMS messaging program</h2>
            <div className="mt-6 space-y-4 text-gray-700">
              <p>
                We send <strong>transactional text messages only</strong> — appointment
                confirmations, reminders, and service follow-ups related to a request the customer
                made by phone. We do not send marketing or promotional messages.
              </p>
              <p>
                <strong>Consent is collected verbally during the call.</strong> Before any text is
                sent, the agent asks the caller for permission to text the number they provide.
                Message frequency varies; message and data rates may apply. Recipients can reply{' '}
                <strong>STOP</strong> at any time to opt out, or <strong>HELP</strong> for
                assistance.
              </p>
            </div>
            <Link
              href="/sms-policy"
              className="mt-6 inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
            >
              Read our SMS Terms &amp; Privacy Policy
              <span aria-hidden>→</span>
            </Link>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="mx-auto max-w-5xl px-6 py-20">
          <div className="grid gap-10 sm:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Contact us</h2>
              <p className="mt-3 text-gray-600">
                Voice Reception Platform is operated by Aleksandre Pluzhnikovi (Sole Proprietor). We
                are happy to answer questions about the service or our messaging program.
              </p>
            </div>
            <dl className="space-y-4 text-gray-700">
              <div>
                <dt className="text-sm font-semibold text-gray-500">Email</dt>
                <dd>
                  <a
                    href="mailto:omg.aleqsa@gmail.com"
                    className="text-blue-600 hover:text-blue-700"
                  >
                    omg.aleqsa@gmail.com
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-sm font-semibold text-gray-500">Phone</dt>
                <dd>
                  <a href="tel:+995557702070" className="text-blue-600 hover:text-blue-700">
                    +995 557 702 070
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-sm font-semibold text-gray-500">Location</dt>
                <dd>Kutaisi, Georgia</dd>
              </div>
            </dl>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-6 py-8 text-sm text-gray-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} Voice Reception Platform · Aleksandre Pluzhnikovi (Sole
            Proprietor) · Kutaisi, Georgia
          </p>
          <div className="flex gap-4">
            <Link href="/sms-policy" className="hover:text-gray-900">
              SMS Terms &amp; Privacy
            </Link>
            <a href="mailto:omg.aleqsa@gmail.com" className="hover:text-gray-900">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
