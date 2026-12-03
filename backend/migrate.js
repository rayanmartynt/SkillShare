import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { readdir } from 'node:fs/promises'
import { pool } from './db.js'

const migrationsDirectory = fileURLToPath(new URL('./migrations/', import.meta.url))
const client = await pool.connect()

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `)

  const migrationNames = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort()

  for (const migrationName of migrationNames) {
    const { rowCount } = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [migrationName])
    if (rowCount > 0) {
      console.log(`${migrationName} already applied`)
      continue
    }

    await client.query('BEGIN')
    try {
      const migration = await readFile(path.join(migrationsDirectory, migrationName), 'utf8')
      await client.query(migration)
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [migrationName])
      await client.query('COMMIT')
      console.log(`Applied ${migrationName}`)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  }
} catch (error) {
  console.error('Database migration failed', error)
  process.exitCode = 1
} finally {
  client.release()
  await pool.end()
}
