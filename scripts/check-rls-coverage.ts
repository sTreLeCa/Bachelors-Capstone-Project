import { config } from 'dotenv';
config({ path: '.env.local' });

import postgres from 'postgres';

const G = '\x1b[32m';
const R = '\x1b[31m';
const B = '\x1b[1m';
const Z = '\x1b[0m';

interface PgTableRow {
  tablename: string;
  rowsecurity: boolean;
}

async function main(): Promise<void> {
  const dbUrl = process.env['DATABASE_URL'];
  if (!dbUrl) {
    console.error('Missing required env var: DATABASE_URL');
    console.error('Set it to your Supabase direct connection string in .env.local');
    process.exit(1);
  }

  const sql = postgres(dbUrl, { max: 1 });

  try {
    const rows = await sql<PgTableRow[]>`
      SELECT tablename, rowsecurity
      FROM pg_catalog.pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `;

    const missing = rows.filter((r) => !r.rowsecurity);

    console.log(`\n${B}RLS Coverage Check${Z}`);
    console.log(`  Scanned ${rows.length} table(s) in the public schema\n`);

    for (const row of rows) {
      const icon = row.rowsecurity ? `${G}✓${Z}` : `${R}✗${Z}`;
      console.log(`  ${icon} ${row.tablename}`);
    }

    if (missing.length === 0) {
      console.log(`\n${G}All ${rows.length} tables have RLS enabled.${Z}\n`);
      return;
    }

    console.log(`\n${R}${missing.length} table(s) are missing RLS:${Z}`);
    for (const row of missing) {
      console.log(`  ${R}→${Z} ${row.tablename}`);
    }
    console.log(
      `\nFix: ALTER TABLE public.<tablename> ENABLE ROW LEVEL SECURITY;\n`,
    );
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\n${R}Fatal:${Z} ${msg}`);
  process.exit(1);
});
