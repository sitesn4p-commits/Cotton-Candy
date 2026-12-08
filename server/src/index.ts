import { env } from './config.js'
import { connectDatabase } from './database.js'
import { app } from './app.js'

export { app }
export default app

if (!process.env.VERCEL) app.listen(env.port, () => {
  console.info(`Cotton Candy API listening on ${env.serverUrl}`)
  void connectDatabase().catch((error: unknown) => console.error('MySQL connection failed; the API will remain available while it reconnects.', error))
})
