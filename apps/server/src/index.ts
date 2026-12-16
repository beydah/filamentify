import { createApp } from "./app.js"
import { config } from "./config.js"
import { farmHub } from "./services/printer-adapters.js"

const app = createApp()

app.listen(config.port, () => {
  farmHub.start()
  console.log(`Filamentify server is running on http://localhost:${config.port}`)
})

process.on("SIGTERM", () => {
  farmHub.stop()
  process.exit(0)
})
