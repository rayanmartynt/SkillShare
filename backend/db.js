import 'dotenv/config'
import pg from 'pg'

const { Pool } = pg

const requiredDatabaseSettings = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']
const missingDatabaseSettings = requiredDatabaseSettings.filter((setting) => !process.env[setting])

if (missingDatabaseSettings.length > 0) {
  throw new Error(`Missing PostgreSQL settings: ${missingDatabaseSettings.join(', ')}`)
}

export const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: Number(process.env.DATABASE_POOL_SIZE ?? 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
})

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error', error)
})
