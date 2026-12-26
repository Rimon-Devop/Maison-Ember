// Proves that a backup of the LOCAL database can be restored: it dumps the database, restores the
// dump into a new, empty database beside it, compares every table, and removes the copy again.
// It never touches a hosted project. Usage: node scripts/restore-drill.mjs
import { execFileSync } from "node:child_process";

const CONTAINER = "supabase_db_Maison-Ember";
const COPY = "restore_drill";
const docker = (command, input) =>
  execFileSync("docker", ["exec", "-i", CONTAINER, "sh", "-c", command], {
    input,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["pipe", "pipe", "pipe"],
  });
const sql = (database, text) =>
  docker(`psql -X -q -tA -v ON_ERROR_STOP=1 -U supabase_admin -d ${database}`, text).trim();

const SCHEMAS = "('app', 'api', 'private', 'auth')";
/** One line for each table, with the number of rows and a checksum of all of them. */
const TABLES = `select format('select %L || '' '' || count(*) || '' '' || coalesce(md5(string_agg(t::text, chr(10) order by t::text)), ''-'') from %I.%I t;',
    n.nspname || '.' || c.relname, n.nspname, c.relname)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname in ${SCHEMAS} order by n.nspname, c.relname`;
/** The rules that protect the data. Brackets are left out, because PostgreSQL may write them anew: constraints, row rules, triggers, functions and rights. */
const RULES = `
  select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || translate(pg_get_constraintdef(oid), '() ', '') from pg_constraint
    where connamespace::regnamespace::text in ${SCHEMAS} and conrelid <> 0
  union all select 'policy ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || coalesce(qual, '') from pg_policies
    where schemaname in ${SCHEMAS}
  union all select 'row rules ' || oid::regclass || ' ' || relrowsecurity from pg_class
    where relkind = 'r' and relnamespace::regnamespace::text in ${SCHEMAS}
  union all select 'trigger ' || tgrelid::regclass || ' ' || tgname from pg_trigger
    where not tgisinternal and (select relnamespace::regnamespace::text from pg_class where oid = tgrelid) in ${SCHEMAS}
  union all select 'function ' || oid::regprocedure || ' ' || md5(prosrc) || ' ' || coalesce(array(select a::text from unnest(proacl) a order by 1)::text, '') from pg_proc
    where pronamespace::regnamespace::text in ${SCHEMAS}
  -- The secret behind private links and codes. Without it, no link would open after a restore.
  union all select 'secret ' || md5(private.keyed_hash('restore drill'))
  order by 1`;
const read = (database) => ({
  tables: sql(database, sql(database, `set search_path = ''; ${TABLES}`)).split("\n"),
  rules: sql(database, `set search_path = ''; ${RULES}`).split("\n"),
});

const drop = () => sql("postgres", `drop database if exists ${COPY} with (force)`);
const started = Date.now();
let failed = false;
try {
  drop();
  const before = read("postgres");
  // The schedule of the cleanup jobs can live in one database only, so it is not part of the copy.
  docker(
    `pg_dump -U supabase_admin -Fc --exclude-extension=pg_cron --exclude-schema=cron -f /tmp/${COPY}.dump postgres`,
  );
  sql("postgres", `create database ${COPY} template template0`);
  const report = docker(
    `pg_restore -U supabase_admin -d ${COPY} /tmp/${COPY}.dump 2>&1 | grep -E "error:|Command was:" || true`,
  );
  const after = read(COPY);
  const lost = (kind) => before[kind].filter((line) => !after[kind].includes(line));
  const rows = before.tables.reduce((sum, line) => sum + Number(line.split(" ")[1]), 0);
  for (const line of [...lost("tables"), ...lost("rules")])
    console.log(`Not the same: ${line.slice(0, 160)}`);
  failed = lost("tables").length + lost("rules").length > 0;
  if (report.trim()) console.log(`The restore reported:\n${report.trim()}`);
  console.log(
    `${failed ? "FAILED" : "Restored"}: ${before.tables.length} tables, ${rows} rows and ${before.rules.length} rules compared in ${((Date.now() - started) / 1000).toFixed(1)} s`,
  );
} finally {
  drop();
  docker(`rm -f /tmp/${COPY}.dump`);
}
process.exit(failed ? 1 : 0);
