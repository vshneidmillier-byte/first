import { app } from "@/server/app"

export const dynamic = "force-dynamic"

// Hono speaks the standard Request/Response, so Next.js can call it directly.
const handler = (request: Request) => app.fetch(request)

export {
  handler as GET,
  handler as POST,
  handler as PUT,
  handler as DELETE,
}
