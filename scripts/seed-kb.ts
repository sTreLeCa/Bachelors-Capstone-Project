/**
 * scripts/seed-kb.ts
 *
 * Directly embeds and inserts HVAC FAQ chunks into kb_documents + kb_chunks
 * for the demo tenant. Bypasses the cron-based ingest pipeline.
 *
 * Run: npm run seed:kb
 */
import { config } from 'dotenv';
config({ path: '.env.local' });

import { createClient } from '@supabase/supabase-js';

const TENANT_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const EMBEDDING_MODEL = 'gemini-embedding-001';

const url = process.env['SUPABASE_URL'] ?? '';
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
const geminiKey = process.env['GEMINI_API_KEY'] ?? '';

if (!url || !serviceKey || !geminiKey) {
  console.error('Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or GEMINI_API_KEY');
  process.exit(1);
}

const db = createClient(url, serviceKey, { auth: { persistSession: false } });

async function embedText(text: string): Promise<number[]> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent?key=${geminiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: { parts: [{ text }] } }),
    },
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini embed failed ${res.status}: ${body}`);
  }
  const json = (await res.json()) as { embedding: { values: number[] } };
  return json.embedding.values;
}

// ── HVAC FAQ content ──────────────────────────────────────────────────────────
// Each entry becomes one kb_chunk. Content is written to answer the 15
// in-domain eval questions. Out-of-scope queries (capital of France, etc.)
// will not match these chunks above the 0.8 similarity threshold.

const chunks: { text: string; tags: string[] }[] = [
  {
    text: 'Comfort Pro HVAC business hours: Monday through Friday 8:00 AM to 6:00 PM, Saturday 9:00 AM to 2:00 PM. We are closed on Sundays. For emergencies outside business hours, we offer emergency callout service — call our main line and select the emergency option.',
    tags: ['POLICY'],
  },
  {
    text: 'Yes, we repair air conditioners of all makes and models. Our AC Repair service is 90 minutes and covers diagnosis and repair of cooling systems including split systems, central AC units, and ductless mini-splits.',
    tags: ['APPROVED_PRICING'],
  },
  {
    text: 'An AC tune-up or annual maintenance visit is priced at a flat rate. Our Annual Maintenance service includes a full system inspection, coil cleaning, refrigerant check, filter replacement, and performance test. Contact us for current pricing — we also offer seasonal promotions.',
    tags: ['APPROVED_PRICING'],
  },
  {
    text: 'Yes, we service all residential heating systems including gas furnaces, heat pumps, electric furnaces, and boilers. Our technicians are trained on all major residential heating equipment.',
    tags: ['POLICY'],
  },
  {
    text: 'We work on all major furnace and HVAC brands including Carrier, Trane, Lennox, Rheem, Goodman, York, American Standard, Bryant, and Heil. If your brand is not listed, contact us — we service virtually all residential HVAC equipment.',
    tags: ['POLICY'],
  },
  {
    text: 'We offer emergency HVAC service for urgent situations such as complete system failures in extreme weather. Our Emergency Callout service is a 90-minute visit available outside regular business hours. Emergency rates may apply.',
    tags: ['POLICY'],
  },
  {
    text: 'A typical central AC installation takes between 4 and 8 hours depending on the system size, existing ductwork condition, and any modifications needed. Mini-split installations may take 3 to 6 hours. Our technician will give you a more precise estimate after the initial assessment.',
    tags: ['POLICY'],
  },
  {
    text: 'Yes, we provide free in-home estimates for new HVAC installations and major system replacements. A Diagnostic visit may be required before a repair estimate on existing equipment. Contact us to schedule your free installation estimate.',
    tags: ['APPROVED_PRICING'],
  },
  {
    text: 'We accept cash, all major credit cards (Visa, Mastercard, American Express, Discover), and offer financing options for larger installations. Financing is subject to credit approval.',
    tags: ['APPROVED_PRICING'],
  },
  {
    text: 'Yes, ductwork cleaning and inspection is available as part of our maintenance services. We inspect ducts for leaks, blockages, and contamination. Duct sealing and cleaning can significantly improve system efficiency and indoor air quality.',
    tags: ['POLICY'],
  },
  {
    text: 'All Comfort Pro HVAC technicians are fully licensed, insured, and NATE-certified (North American Technician Excellence). We carry general liability insurance and workers compensation. Our technicians undergo background checks and ongoing training.',
    tags: ['POLICY'],
  },
  {
    text: 'Yes, we offer Annual Maintenance plans that include a scheduled tune-up visit each year. Regular maintenance helps prevent breakdowns, maintains manufacturer warranty validity, and extends equipment life. Contact us for plan details and pricing.',
    tags: ['APPROVED_PRICING'],
  },
  {
    text: 'Our service area covers Austin, TX and surrounding communities. ZIP codes we serve include 78702, 78703, 78704, 78705, and 78731. If your ZIP code is not listed, call us — we may still be able to help depending on technician availability.',
    tags: ['POLICY'],
  },
  {
    text: 'Yes, we install and service heat pumps including air-source and dual-fuel hybrid heat pump systems. Heat pumps provide efficient heating and cooling in one unit. We install all major heat pump brands and perform heat pump repairs and seasonal tune-ups.',
    tags: ['POLICY'],
  },
  {
    text: 'Air filters should typically be replaced every 1 to 3 months depending on filter type, household size, pets, and air quality. Thicker high-MERV filters may last up to 6 months. Check your filter monthly — if it looks grey and clogged, replace it.',
    tags: ['POLICY'],
  },
];

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function main(): Promise<void> {
  console.log(`Seeding KB for tenant ${TENANT_ID} …\n`);

  // 1. Delete any existing demo KB document to allow re-runs
  await db.from('kb_chunks').delete().eq('tenant_id', TENANT_ID);
  await db
    .from('kb_documents')
    .delete()
    .eq('tenant_id', TENANT_ID)
    .eq('title', 'Comfort Pro HVAC FAQ');

  // 2. Insert the parent document record
  const { data: docRaw, error: docErr } = await db
    .from('kb_documents')
    .insert({
      tenant_id: TENANT_ID,
      title: 'Comfort Pro HVAC FAQ',
      storage_path: `${TENANT_ID}/hvac-faq.txt`,
      metadata: { tags: 'POLICY,APPROVED_PRICING', status: 'ready' },
    })
    .select('id')
    .single();

  if (docErr || !docRaw) {
    console.error('Failed to insert kb_document:', docErr?.message);
    process.exit(1);
  }
  const documentId = (docRaw as { id: string }).id;
  console.log(`  Document created: ${documentId}`);

  // 3. Embed and insert each chunk
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    process.stdout.write(`  [${String(i + 1).padStart(2, '0')}/${chunks.length}] Embedding … `);

    let embedding: number[];
    try {
      embedding = await embedText(chunk.text);
    } catch (err) {
      console.error(`\nFailed to embed chunk ${i + 1}:`, err);
      process.exit(1);
    }

    const vecLiteral = `[${embedding.join(',')}]`;

    const { error: chunkErr } = await db.from('kb_chunks').insert({
      tenant_id: TENANT_ID,
      document_id: documentId,
      chunk_index: i,
      chunk_text: chunk.text,
      embedding: vecLiteral,
      metadata: { tags: chunk.tags },
    });

    if (chunkErr) {
      console.error(`\nFailed to insert chunk ${i + 1}:`, chunkErr.message);
      process.exit(1);
    }

    console.log('done');
    if (i < chunks.length - 1) await sleep(250); // respect Gemini rate limit
  }

  console.log(`\nSeeded ${chunks.length} chunks. Run npm run eval:rag to evaluate.\n`);
}

main().catch((err: unknown) => {
  console.error('Fatal:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
