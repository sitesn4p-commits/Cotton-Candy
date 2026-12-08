import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config.js'
import { adminRouter } from './routes/admin.js'
import { authRouter } from './routes/auth.js'
import { publicRouter } from './routes/public.js'

const app = express()
const clientOrigins = [...new Set([
  ...env.clientUrls,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost',
  'https://localhost',
])]

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
app.use(cors({ origin: clientOrigins, methods: ['GET', 'POST', 'PATCH', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }))
app.use(express.json({ limit: '1mb' }))
app.use(morgan('dev'))
app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: 'mysql' }))
app.use('/api/auth', authRouter)
app.use('/api/admin', adminRouter)
app.use('/api', publicRouter)
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error)
  if (error instanceof Error && (error.message.includes('Unknown column') || error.message.includes('doesn\'t exist'))) return res.status(503).json({ message: 'The MySQL schema is not up to date. Import server/sql/schema.sql and try again.' })
  if (error instanceof Error && error.message.includes('MYSQL_URL')) return res.status(503).json({ message: 'MySQL is not configured on the API yet.' })
  return res.status(500).json({ message: 'Something went wrong on the server.' })
})

export { app }
export default app
