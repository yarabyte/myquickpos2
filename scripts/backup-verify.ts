/**
 * Verifies a PostgreSQL dump can be restored into a throwaway database.
 *
 * Usage:
 *   DUMP_PATH=./backups/latest.dump VERIFY_DATABASE_URL=postgresql://... pnpm backup:verify
 *
 * Exits 0 on success. Does not modify production DATABASE_URL.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const dumpPath = process.env.DUMP_PATH;
const verifyUrl = process.env.VERIFY_DATABASE_URL;

function fail(message: string): never {
  process.stderr.write(`[backup:verify] ${message}\n`);
  process.exit(1);
}

if (!dumpPath) {
  fail("DUMP_PATH manquant");
}
if (!verifyUrl) {
  fail("VERIFY_DATABASE_URL manquant (base jetable, pas la prod)");
}
if (!existsSync(dumpPath)) {
  fail(`fichier introuvable: ${dumpPath}`);
}

const prodUrl = process.env.DATABASE_URL;
if (prodUrl && verifyUrl === prodUrl) {
  fail("VERIFY_DATABASE_URL ne doit pas être égal à DATABASE_URL");
}

try {
  execFileSync(
    "pg_restore",
    ["--clean", "--if-exists", "--no-owner", "--dbname", verifyUrl, dumpPath],
    { stdio: "inherit" },
  );
} catch {
  // Custom format dumps use pg_restore; plain SQL uses psql.
  try {
    execFileSync("psql", [verifyUrl, "-f", dumpPath], { stdio: "inherit" });
  } catch {
    fail("restauration échouée (pg_restore et psql)");
  }
}

try {
  execFileSync("psql", [verifyUrl, "-c", 'SELECT COUNT(*) FROM "User";'], {
    stdio: "inherit",
  });
} catch {
  fail("requête de contrôle User échouée");
}

process.stdout.write("[backup:verify] OK\n");
