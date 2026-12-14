import mysql, { type Pool, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise'
import { env } from './config.js'

let pool: Pool | null = null

function getPool() {
  if (!env.mysqlUrl) {
    throw new Error('MYSQL_URL is not configured. Add a MySQL connection string before starting the API.')
  }
  if (!pool) {
    const connectionUrl = new URL(env.mysqlUrl)
    if (!['mysql:', 'mariadb:'].includes(connectionUrl.protocol)) {
      throw new Error('MYSQL_URL must use the mysql:// or mariadb:// protocol.')
    }

    const configuredSsl = connectionUrl.searchParams.get('ssl')?.toLowerCase()
    const configuredSslMode = connectionUrl.searchParams.get('sslmode')?.toLowerCase()
    const usesTiDB = connectionUrl.hostname.endsWith('.tidbcloud.com')
    const requiresTls = usesTiDB || ['true', 'required', 'verify_ca', 'verify_identity'].includes(configuredSsl || '') || ['required', 'verify_ca', 'verify_identity'].includes(configuredSslMode || '')

    pool = mysql.createPool({
      host: connectionUrl.hostname,
      port: Number(connectionUrl.port || 3306),
      user: decodeURIComponent(connectionUrl.username),
      password: decodeURIComponent(connectionUrl.password),
      database: decodeURIComponent(connectionUrl.pathname.replace(/^\//, '')),
      ...(requiresTls ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {}),
      connectionLimit: 5,
      waitForConnections: true,
    })
  }
  return pool
}

export async function query<T = RowDataPacket[]>(sql: string, values: any[] = []): Promise<T> {
  const [rows] = await getPool().execute(sql, values)
  return rows as T
}

export async function queryOne<T = any>(sql: string, values: any[] = []): Promise<T> {
  const rows = await query<T[]>(sql, values)
  return (rows[0] || null) as T
}

export async function execute(sql: string, values: any[] = []) {
  const [result] = await getPool().execute<ResultSetHeader>(sql, values)
  return result
}

export async function connectDatabase() {
  await getPool().query('SELECT 1')
  console.info('Connected to MySQL.')
}
