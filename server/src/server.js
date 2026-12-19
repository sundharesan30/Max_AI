import { getPrisma, disconnectDatabase } from './config/database.js'
import { getEnv } from './config/env.js'
import { createApp } from './app.js'

const env = getEnv()
await getPrisma().$connect()
const app = createApp()
const server = app.listen(env.PORT, '0.0.0.0', (error) => {
  if (error) throw error
  console.log(`MAX API listening on port ${env.PORT}`)
})

async function shutdown(signal) {
  console.log(`${signal} received; closing MAX API`)
  server.close(async () => {
    await disconnectDatabase()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('uncaughtException', (error) => {
  const code = String(error?.code || '')
  if (code === 'ECONNRESET' || code === 'EPIPE' || code === 'ECONNABORTED' || code === 'ERR_HTTP2_STREAM_ERROR') {
    console.warn('[max-server] Suppressed transient outbound socket error:', code, error?.message)
    return
  }
  console.error('[max-server] Fatal uncaught exception:', error)
  process.exit(1)
})

process.on('unhandledRejection', (reason) => {
  console.warn('[max-server] Unhandled promise rejection:', reason?.message || reason)
})

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
