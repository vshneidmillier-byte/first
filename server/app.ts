import { Hono } from "hono"

import type { Party } from "@/lib/contracts/wallet"
import { createCore } from "./core/routes"
import { clearEvents, eventsAfter, record, reply, setOrigin } from "./internal"
import { createOperator } from "./operator/routes"
import { createProvider, type ProviderOptions } from "./provider/routes"

const PARTIES = ["provider", "core", "operator"]

// One process for now. The modules talk to each other over signed HTTP only
// (server/internal.ts), so each can move to its own service later.
export function createApp(options: ProviderOptions = {}) {
  const app = new Hono().basePath("/api")

  app.use("*", async (c, next) => {
    const url = new URL(c.req.url)
    setOrigin(url.origin)

    // Calls between modules log themselves; here we log what the browser sends.
    const target = url.pathname.split("/")[2]
    const fromBrowser =
      c.req.method === "POST" &&
      !c.req.header("x-flow-from") &&
      PARTIES.includes(target)
    if (!fromBrowser) return next()

    const started = Date.now()
    const request = await c.req.raw.clone().json().catch(() => null)
    await next()
    record({
      from: "browser",
      to: target as Party,
      path: url.pathname.slice(`/api/${target}`.length),
      status: c.res.status,
      ms: Date.now() - started,
      request,
      response: await c.res.clone().json().catch(() => null),
    })
  })

  app.get("/health", () => reply(200, { status: "ok" }))
  app.get("/flow/events", (c) =>
    reply(200, eventsAfter(Number(c.req.query("after") ?? 0)))
  )
  app.delete("/flow/events", () => {
    clearEvents()
    return reply(200, { cleared: true })
  })

  app.route("/provider", createProvider(options))
  app.route("/core", createCore())
  app.route("/operator", createOperator())
  return app
}

export const app = createApp()
