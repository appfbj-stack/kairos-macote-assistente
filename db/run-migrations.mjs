import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

const MAX_ATTEMPTS = 12;
const RETRY_DELAY_MS = 2000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connectWithRetry(connectionString) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const pool = new Pool({ connectionString });
    try {
      await pool.query("SELECT 1");
      return pool;
    } catch (err) {
      lastError = err;
      await pool.end().catch(() => {});
      console.warn(
        `[db:migrate] PostgreSQL indisponível (tentativa ${attempt}/${MAX_ATTEMPTS}), aguardando ${RETRY_DELAY_MS}ms...`,
      );
      await sleep(RETRY_DELAY_MS);
    }
  }
  throw lastError;
}

async function main() {
  const databaseUrl = (process.env.DATABASE_URL || "").trim();
  if (!databaseUrl) {
    console.log("[db:migrate] DATABASE_URL não definida; pulando migrações automáticas.");
    return;
  }

  const migrationsDir = path.resolve(process.cwd(), "db", "migrations");
  if (!fs.existsSync(migrationsDir)) {
    console.log("[db:migrate] Pasta db/migrations não encontrada.");
    return;
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.log("[db:migrate] Nenhuma migração SQL encontrada.");
    return;
  }

  const pool = await connectWithRetry(databaseUrl);
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    for (const file of files) {
      const already = await pool.query(
        "SELECT 1 FROM schema_migrations WHERE filename = $1 LIMIT 1",
        [file],
      );
      if (already.rows.length > 0) {
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log(`[db:migrate] Migração aplicada: ${file}`);
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    console.log("[db:migrate] Banco kairos_assistente sincronizado.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[db:migrate] Falha crítica nas migrações:", err);
  process.exit(1);
});
