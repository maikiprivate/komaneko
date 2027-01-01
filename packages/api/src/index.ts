// 駒猫 API エントリーポイント
import { buildApp } from './app.js'
import { initErrorReporting } from './shared/monitoring/errorReporter.js'

// 落ちたときのエラーを Sentry に送る（SENTRY_DSN がないときは何もしない）
initErrorReporting()

const PORT = Number(process.env.PORT) || 3000
const HOST = process.env.HOST || '0.0.0.0'

async function main() {
  const app = await buildApp()

  try {
    await app.listen({ port: PORT, host: HOST })
    console.log(`Server listening on http://${HOST}:${PORT}`)
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}

main()
