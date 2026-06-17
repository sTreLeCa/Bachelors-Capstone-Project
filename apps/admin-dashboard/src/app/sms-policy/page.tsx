import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'SMS Terms & Privacy',
  description: 'How we use SMS messaging and how consent is obtained.',
};

export default function SmsPolicy() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-bold tracking-tight">SMS Terms &amp; Privacy</h1>

      <section className="mt-8 space-y-4 text-gray-700">
        <h2 className="text-xl font-semibold text-gray-900">About our messaging program</h2>
        <p>
          We operate an AI-assisted phone reception service for local home-service businesses (for
          example, heating, ventilation, air-conditioning, and plumbing companies). When a customer
          calls a participating business, our system helps schedule service appointments and sends
          related text messages.
        </p>

        <h2 className="text-xl font-semibold text-gray-900">What messages we send</h2>
        <p>
          We send transactional SMS messages only: appointment confirmations, appointment reminders,
          and follow-up requests related to a service the customer has requested by phone. We do not
          send marketing or promotional messages.
        </p>

        <h2 className="text-xl font-semibold text-gray-900">How consent is obtained</h2>
        <p>
          Consent to receive SMS is collected verbally during the inbound phone call, before any
          message is sent. The agent asks the caller for permission using the following script:
        </p>
        <blockquote className="border-l-4 border-blue-200 bg-blue-50 px-4 py-3 italic text-gray-800">
          &ldquo;Before we finish, is it okay if we send you a text message confirming your
          appointment details and reminders to this number? Message and data rates may apply. You
          can reply STOP at any time to opt out, or HELP for help. Do I have your permission to text
          you?&rdquo;
        </blockquote>
        <p>
          A message is sent only if the caller verbally agrees and provides a number. Consent is not
          a condition of receiving service.
        </p>

        <h2 className="text-xl font-semibold text-gray-900">Frequency, rates, and opt-out</h2>
        <p>
          Message frequency depends on the customer&apos;s appointment (typically a confirmation and
          one or more reminders). Message and data rates may apply. Recipients can reply{' '}
          <strong>STOP</strong> at any time to opt out of further messages, or reply{' '}
          <strong>HELP</strong> for assistance.
        </p>

        <h2 className="text-xl font-semibold text-gray-900">Privacy</h2>
        <p>
          Phone numbers and appointment details are used solely to provide the requested service and
          the messages described above. We do not sell or share this information with third parties
          for their own marketing.
        </p>
      </section>
    </main>
  );
}
