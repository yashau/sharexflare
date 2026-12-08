/**
 * The Worker. One script serves two hostnames, which may also be one and the same:
 *
 *   PUBLIC_HOST   uploaded files, the ShareX upload endpoint, deletion links
 *   CONSOLE_HOST  the file browser and device management, behind Access
 *
 * Static build files are served before this code runs (see wrangler.jsonc).
 * Everything else on the console host, every page, server function call and
 * file preview, is served only after its Access JWT has been verified here.
 */
import handler from "@tanstack/react-start/server-entry"
import type { Identity } from "./server/auth"
import { authenticate } from "./server/auth"
import { errorResponse, AppError } from "./server/errors"
import { crossSiteRefusal } from "./server/guards"
import { purgeExpiredTrash } from "./server/files"
import { handlePublic, isPublicPath, serveFile } from "./server/public"
import { missingSettings, setting, setupPage, trashDays } from "./server/settings"

export interface RequestContext {
  identity: Identity
}

declare module "@tanstack/react-router" {
  interface Register {
    server: { requestContext: RequestContext }
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
}

function withHeaders(response: Response, headers: Record<string, string>): Response {
  const out = new Response(response.body, response)
  for (const [name, value] of Object.entries(headers)) {
    if (!out.headers.has(name)) out.headers.set(name, value)
  }
  return out
}

async function handleConsole(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)

  const refusal = crossSiteRefusal(request, url)
  if (refusal) return refusal

  let identity: Identity
  try {
    identity = await authenticate(request, env)
  } catch (error) {
    // A fresh deploy before Access is set up: say what to set, not a bare error.
    if (error instanceof AppError && error.code === "MISCONFIGURED") {
      return setupPage(missingSettings(env))
    }
    return errorResponse(error)
  }

  // Thumbnails and previews, trashed files included: the public route serves
  // live files only.
  const preview = /^\/_file\/([^/]+)$/.exec(url.pathname)
  if (preview && (request.method === "GET" || request.method === "HEAD")) {
    return serveFile(request, env, preview[1]!, { includeTrashed: true })
  }

  // tsc types `context` from the Register augmentation above. Vite+'s type
  // checker resolves the start handler's copy of the router types separately
  // and misses it, so the options are typed against the handler directly.
  const options = { context: { identity } } as Parameters<typeof handler.fetch>[1]
  const response = await handler.fetch(request, options)
  return withHeaders(response, { ...SECURITY_HEADERS, "Cache-Control": "private, no-store" })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const hostname = url.hostname.toLowerCase()
    const publicHost = setting(env, "PUBLIC_HOST").toLowerCase()
    const consoleHost = setting(env, "CONSOLE_HOST").toLowerCase()
    // Until both hosts are set, every hostname gets the setup instructions.
    if (!publicHost || !consoleHost) return setupPage(missingSettings(env))
    const isPublicHost = hostname === publicHost
    const isConsoleHost = hostname === consoleHost

    try {
      // With one hostname for both, the public paths are the public host's and
      // everything else is the console's.
      if (isPublicHost && (!isConsoleHost || isPublicPath(url.pathname))) {
        return await handlePublic(request, env)
      }
      if (isConsoleHost) return await handleConsole(request, env)
    } catch (error) {
      return errorResponse(error)
    }
    return new Response("Not found", { status: 404 })
  },

  scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      purgeExpiredTrash(env.DB, env.FILES, trashDays(env)).then(
        (purged) => console.log("trash purge", { purged }),
        (error: unknown) => console.error("trash purge failed", error)
      )
    )
  },
} satisfies ExportedHandler<Env>
