#!/usr/bin/env node
/**
 * Carga de um evento de tamanho real (FASE 177): `node ops/perf/carga-de-evento.mjs --criar | --apagar`
 *
 * O seed tem 5 inscrições — com isso toda página responde em dezenas de milissegundos e nenhuma
 * medição de `<Suspense>` diz alguma coisa. Esta carga cria UMA instituição própria
 * (`carga-f177`), separada do `ufba-demo`, com o volume de um congresso médio, e dá à conta
 * `owner@eventflow.test` o papel de dono nela, para o medidor (`paginas-admin.mjs --tenant=carga-f177`)
 * entrar.
 *
 * É FIXTURE DE MEDIÇÃO: grava direto no banco (não pelos serviços), sem e-mail, fila ou XP.
 * `--apagar` remove tudo o que ela criou — a instituição e as contas `carga-f177-*`.
 * Recusa rodar fora desta máquina.
 */
import 'dotenv/config';
import pg from 'pg';

const URL_BANCO = process.env.MIGRATE_DATABASE_URL ?? '';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(URL_BANCO)) throw new Error('a carga só roda contra o banco desta máquina');

const SLUG = 'carga-f177';
const PESSOAS = 3000;
const ATIVIDADES = 20;
const PRESENTES = 2400;
const TRABALHOS = 300;
const DEMANDAS = 200;

const db = new pg.Client({ connectionString: URL_BANCO });
await db.connect();
/** Apagar milhares de contas varre as FKs `ON DELETE SET NULL`; o limite de comando do runtime não serve aqui. */
await db.query('SET statement_timeout = 0');

async function apagar() {
  const { rows } = await db.query('SELECT id FROM tenants WHERE slug = $1', [SLUG]);
  if (rows[0]) {
    const tenantId = rows[0].id;
    // A ordem respeita as FKs sem cascata.
    for (const tabela of [
      'certificates', 'attendances', 'registrations', 'submissions', 'demands', 'demand_columns',
      'demand_boards', 'activities', 'role_assignments', 'user_tenant_profiles', 'audit_logs', 'events',
    ]) {
      await db.query(`DELETE FROM "${tabela}" WHERE "tenantId" = $1`, [tenantId]);
    }
    await db.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
  }
  const contas = await db.query(`DELETE FROM "user" WHERE email LIKE 'carga-f177-%@example.test'`);
  console.log(`carga removida (${contas.rowCount} contas).`);
}

async function criar() {
  await apagar();
  await db.query('BEGIN');

  const tenant = (
    await db.query(
      `INSERT INTO tenants (id, slug, name, status, plan, "updatedAt") VALUES (gen_random_uuid(), $1, 'Carga F177', 'ACTIVE', 'ENTERPRISE', now()) RETURNING id`,
      [SLUG],
    )
  ).rows[0].id;
  const owner = (await db.query(`SELECT id FROM "user" WHERE email = 'owner@eventflow.test'`)).rows[0]?.id;
  if (!owner) throw new Error('rode npm run db:seed:dev antes (falta owner@eventflow.test)');

  await db.query(
    `INSERT INTO user_tenant_profiles (id, "tenantId", "userId", status, kind, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'ACTIVE', 'MEMBER', now())`,
    [tenant, owner],
  );
  await db.query(
    `INSERT INTO role_assignments (id, "tenantId", "userId", role, scope, reason, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'OWNER', 'TENANT', 'carga-f177', now())`,
    [tenant, owner],
  );

  const evento = (
    await db.query(
      `INSERT INTO events (id, "tenantId", slug, title, status, "startsAt", "endsAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'congresso-carga', 'Congresso de Carga', 'REGISTRATION_OPEN',
               now() + interval '20 days', now() + interval '23 days', now()) RETURNING id`,
      [tenant],
    )
  ).rows[0].id;

  await db.query(
    `INSERT INTO activities (id, "tenantId", "eventId", slug, title, "startsAt", "endsAt", capacity, "updatedAt")
     SELECT gen_random_uuid(), $1, $2, 'atividade-' || n, 'Atividade ' || n,
            now() + interval '20 days' + (n || ' hours')::interval,
            now() + interval '20 days' + ((n + 1) || ' hours')::interval, 200, now()
       FROM generate_series(1, $3::int) n`,
    [tenant, evento, ATIVIDADES],
  );

  await db.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "updatedAt")
     SELECT gen_random_uuid(), 'Pessoa de Carga ' || n, 'carga-f177-' || n || '@example.test', true, now()
       FROM generate_series(1, $1::int) n`,
    [PESSOAS],
  );
  const pessoas = `SELECT id, row_number() OVER (ORDER BY email) AS n FROM "user" WHERE email LIKE 'carga-f177-%@example.test'`;

  await db.query(
    `INSERT INTO user_tenant_profiles (id, "tenantId", "userId", status, kind, "updatedAt")
     SELECT gen_random_uuid(), $1, p.id, 'ACTIVE', 'PARTICIPANT', now() FROM (${pessoas}) p`,
    [tenant],
  );
  await db.query(
    `INSERT INTO registrations (id, "tenantId", "eventId", "userId", status, "createdAt", "updatedAt")
     SELECT gen_random_uuid(), $1, $2, p.id, 'CONFIRMED', now() - (p.n || ' minutes')::interval, now() FROM (${pessoas}) p`,
    [tenant, evento],
  );
  /** Cada pessoa em uma atividade: 150 por atividade. */
  await db.query(
    `INSERT INTO registrations (id, "tenantId", "eventId", "activityId", "userId", status, "updatedAt")
     SELECT gen_random_uuid(), $1, $2, a.id, p.id, 'CONFIRMED', now()
       FROM (${pessoas}) p
       JOIN (SELECT id, row_number() OVER (ORDER BY slug) - 1 AS k FROM activities WHERE "eventId" = $2) a
         ON a.k = (p.n % $3)`,
    [tenant, evento, ATIVIDADES],
  );
  await db.query(
    `INSERT INTO attendances (id, "tenantId", "eventId", "userId", source, "checkedInAt", "updatedAt")
     SELECT gen_random_uuid(), $1, $2, p.id, 'MANUAL_STAFF', now(), now() FROM (${pessoas}) p WHERE p.n <= $3`,
    [tenant, evento, PRESENTES],
  );
  await db.query(
    `INSERT INTO certificates (id, "tenantId", "eventId", "userId", kind, status, "validationCode", title,
                               "recipientName", "bodyText", "issuedAt", "updatedAt")
     SELECT gen_random_uuid(), $1, $2, p.id, 'ATTENDANCE', 'ISSUED', 'CARGA' || lpad(p.n::text, 8, '0'),
            'Certificado de participação', 'Pessoa de Carga ' || p.n, 'Participou do Congresso de Carga.', now(), now()
       FROM (${pessoas}) p WHERE p.n <= $3`,
    [tenant, evento, PRESENTES],
  );
  await db.query(
    `INSERT INTO submissions (id, "tenantId", "eventId", protocol, title, abstract, status, "submittedById",
                              "submittedAt", "updatedAt")
     SELECT gen_random_uuid(), $1, $2, 'CARGA-' || p.n, 'Trabalho ' || p.n, 'Resumo do trabalho ' || p.n,
            (ARRAY['SUBMITTED','UNDER_REVIEW','ACCEPTED','REJECTED']::"SubmissionStatus"[])[1 + p.n % 4],
            p.id, now() - (p.n || ' hours')::interval, now()
       FROM (${pessoas}) p WHERE p.n <= $3`,
    [tenant, evento, TRABALHOS],
  );

  const quadro = (
    await db.query(
      `INSERT INTO demand_boards (id, "tenantId", "eventId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
      [tenant, evento],
    )
  ).rows[0].id;
  await db.query(
    `INSERT INTO demand_columns (id, "tenantId", "boardId", name, position, "isDone", "updatedAt")
     SELECT gen_random_uuid(), $1, $2, nome, pos, pos = 3, now()
       FROM unnest(ARRAY['A fazer','Fazendo','Revisão','Concluído'], ARRAY[0,1,2,3]) AS c(nome, pos)`,
    [tenant, quadro],
  );
  await db.query(
    `INSERT INTO demands (id, "tenantId", "boardId", "eventId", "columnId", title, position, "updatedAt")
     SELECT gen_random_uuid(), $1, $2, $3, c.id, 'Demanda ' || n, n * 10, now()
       FROM generate_series(1, $4::int) n
       JOIN demand_columns c ON c."boardId" = $2 AND c.position = n % 4`,
    [tenant, quadro, evento, DEMANDAS],
  );

  await db.query('COMMIT');
  console.log(
    `carga criada: /t/${SLUG}/administracao/eventos/${evento} — ${PESSOAS} pessoas, ${PESSOAS * 2} inscrições, ` +
      `${PRESENTES} presenças e certificados, ${TRABALHOS} trabalhos, ${DEMANDAS} demandas.`,
  );
}

try {
  if (process.argv.includes('--apagar')) await apagar();
  else if (process.argv.includes('--criar')) await criar();
  else console.log('uso: node ops/perf/carga-de-evento.mjs --criar | --apagar');
} catch (erro) {
  await db.query('ROLLBACK').catch(() => {});
  throw erro;
} finally {
  await db.end();
}
