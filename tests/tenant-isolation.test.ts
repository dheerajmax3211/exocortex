import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { vector } from '@electric-sql/pglite-pgvector';

const ALICE = '00000000-0000-4000-8000-00000000000a';
const MALLORY = '00000000-0000-4000-8000-00000000000b';
const VEC = `[${Array(384).fill(0.1).join(',')}]`;

// Projects exist at different migration levels. The final security migration
// has to protect each of them, not only a freshly built database.
const LEVELS: Record<string, (n: number) => boolean> = {
  'all migrations': () => true,
  'setup from the old README (001-003), then 028': (n) => n <= 3 || n === 28,
  'stopped at 009, then 028': (n) => n <= 9 || n === 28,
};

for (const [level, include] of Object.entries(LEVELS)) describe(level, () => {
let db: PGlite;
let aliceEntity: string;
let aliceEntry: string;

async function as<T>(role: 'anon' | 'authenticated' | 'service_role', userId: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role })]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}

before(async () => {
  db = new PGlite({ extensions: { vector, pg_trgm, uuid_ossp } });
  // The parts of a Supabase project the migrations rely on.
  await db.exec(`
    create extension "uuid-ossp";
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid $$;
    create function auth.role() returns text language sql stable as
      $$ select current_setting('request.jwt.claims', true)::json->>'role' $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    insert into auth.users values ('${ALICE}'), ('${MALLORY}');
  `);
  const dir = path.join(process.cwd(), 'supabase/migrations');
  for (const file of fs.readdirSync(dir).sort().filter((f) => include(Number(f.slice(0, 3))))) {
    try {
      await db.exec(fs.readFileSync(path.join(dir, file), 'utf8'));
    } catch (err) {
      throw new Error(`${file}: ${(err as Error).message}`);
    }
  }
  const entity = await db.query<{ id: string }>(
    `insert into entities (user_id, name, type, embedding) values ($1, 'Secret Diagnosis', 'other', $2) returning id`, [ALICE, VEC]);
  aliceEntity = entity.rows[0].id;
  const other = await db.query<{ id: string }>(
    `insert into entities (user_id, name, type) values ($1, 'Doctor', 'person') returning id`, [ALICE]);
  await db.query(`insert into edges (user_id, src, dst, relation) values ($1, $2, $3, 'treated_by')`, [ALICE, aliceEntity, other.rows[0].id]);
  const entry = await db.query<{ id: string }>(
    `insert into entries (user_id, raw_text, source) values ($1, 'private', 'typed') returning id`, [ALICE]);
  aliceEntry = entry.rows[0].id;
  if (include(26)) await db.query(`insert into extraction_queue (entry_id, user_id, status) values ($1, $2, 'pending')`, [aliceEntry, ALICE]);
});

after(() => db.close());

const search = `select name from search_entities(p_query => 'Secret Diagnosis', p_user_id => $1)`;
const hybrid = `select hybrid_graph_search('${VEC}'::vector, $1)::text as r`;
const hood = `select entity_neighborhood($2, $1)::text as r`;
const related = `select name from list_by_relation($2, 'treated_by', $1)`;

test('an owner can still search their own memories', async () => {
  assert.equal((await as('authenticated', ALICE, search, [ALICE])).length, 1);
  assert.match((await as<{ r: string }>('authenticated', ALICE, hybrid, [ALICE]))[0].r, /Secret Diagnosis/);
  assert.match((await as<{ r: string }>('authenticated', ALICE, hood, [ALICE, aliceEntity]))[0].r, /Secret Diagnosis/);
  assert.equal((await as('authenticated', ALICE, related, [ALICE, aliceEntity])).length, 1);
});

test('search_entities never returns another customer’s memories', async () => {
  assert.deepEqual(await as('authenticated', MALLORY, search, [ALICE]), []);
});

test('hybrid_graph_search never returns another customer’s memories', async () => {
  assert.doesNotMatch((await as<{ r: string }>('authenticated', MALLORY, hybrid, [ALICE]))[0].r, /Secret Diagnosis/);
});

test('entity_neighborhood never returns another customer’s memories', async () => {
  assert.doesNotMatch((await as<{ r: string }>('authenticated', MALLORY, hood, [ALICE, aliceEntity]))[0].r, /Secret Diagnosis/);
});

test('list_by_relation never returns another customer’s memories', async () => {
  assert.deepEqual(await as('authenticated', MALLORY, related, [ALICE, aliceEntity]), []);
});

test('customers cannot claim jobs from the shared extraction queue', { skip: !include(26) }, async () => {
  await assert.rejects(as('authenticated', MALLORY, `select claim_extraction_job('x')`), /permission denied/);
});

test('a customer cannot complete another customer’s extraction job', { skip: !include(26) }, async () => {
  await as('authenticated', MALLORY, `select complete_extraction_job($1, 'failed', 'x')`, [aliceEntry]);
  const { rows } = await db.query<{ status: string }>(`select status from extraction_queue where entry_id = $1`, [aliceEntry]);
  assert.equal(rows[0].status, 'pending');
});

test('visitors who are not signed in cannot call the memory functions', async () => {
  for (const [sql, params] of [[search, [ALICE]], [hybrid, [ALICE]], [hood, [ALICE, aliceEntity]], [related, [ALICE, aliceEntity]]] as const) {
    await assert.rejects(as('anon', null, sql, [...params]), /permission denied/);
  }
});

test('an owner can still change their own entity state', { skip: !include(8) }, async () => {
  await as('authenticated', ALICE, `select mutate_entity_state($1, '{"mood": "calm"}'::jsonb)`, [aliceEntity]);
  const { rows } = await db.query<{ props: { mood?: string } }>(`select props from entities where id = $1`, [aliceEntity]);
  assert.equal(rows[0].props.mood, 'calm');
});

test('a customer cannot change another customer’s entity state', { skip: !include(8) }, async () => {
  await as('authenticated', MALLORY, `select mutate_entity_state($1, '{"hacked": true}'::jsonb)`, [aliceEntity]).catch(() => {});
  const { rows } = await db.query<{ e: string }>(`select row_to_json(e)::text as e from entities e where id = $1`, [aliceEntity]);
  assert.doesNotMatch(rows[0].e, /hacked/);
});

test('Migration 029 isolates subscriptions & calendar tables and blocks self-upgrade or anon reads', { skip: !include(29) }, async () => {
  await db.query(
    `insert into user_subscriptions (user_id, plan, status, stripe_customer_id) values ($1, 'pro', 'active', 'cus_alice')`,
    [ALICE]
  );
  await db.query(
    `insert into calendar_connections (user_id, provider, email, access_token) values ($1, 'google', 'alice@example.com', 'secret_tok')`,
    [ALICE]
  );
  await db.query(
    `insert into calendar_events (user_id, external_id, title, start_at) values ($1, 'evt1', 'Confidential Board Call', now())`,
    [ALICE]
  );

  // Owner reads own subscription & calendar event
  assert.equal((await as('authenticated', ALICE, `select plan from user_subscriptions`)).length, 1);
  assert.equal((await as('authenticated', ALICE, `select title from calendar_events`)).length, 1);

  // Another tenant sees zero rows from Alice
  assert.deepEqual(await as('authenticated', MALLORY, `select * from user_subscriptions`), []);
  assert.deepEqual(await as('authenticated', MALLORY, `select * from calendar_connections`), []);
  assert.deepEqual(await as('authenticated', MALLORY, `select * from calendar_events`), []);

  // Signed-in customer CANNOT self-upgrade their own plan via SQL/REST (only service_role webhook can write!)
  await assert.rejects(
    as('authenticated', MALLORY, `insert into user_subscriptions (user_id, plan, status) values ($1, 'pro', 'active')`, [MALLORY]),
    /permission denied/
  );

  // Anonymous visitors cannot access billing or calendar tables
  await assert.rejects(as('anon', null, `select * from user_subscriptions`), /permission denied/);
  await assert.rejects(as('anon', null, `select * from calendar_connections`), /permission denied/);
  await assert.rejects(as('anon', null, `select * from calendar_events`), /permission denied/);
});
});
