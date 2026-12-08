/**
 * The public host: what ShareX and the people links are shared with talk to.
 * No Access in front of it, so every route here authenticates on its own terms:
 *
 *   POST     /api/upload         a device's bearer token
 *   GET/HEAD /f/<id>[.ext]       none: the unguessable id is the capability
 *   GET/POST /d/<id>/<secret>    the file's own deletion secret (moves it to the trash)
 */
import { extensionOf, kindOf, resolveContentType } from "@/lib/file-kind"
import { fileIdSchema } from "@/lib/schemas"
import { sha256 } from "./crypto"
import { findDeviceByToken } from "./devices"
import { findFile, insertFile, trashDays, trashFiles } from "./files"
import { fileUrl, publicOrigin } from "./origin"
import { objectKey } from "./storage"

export type PublicEnv = Pick<Env, "DB" | "FILES" | "PUBLIC_HOST" | "MAX_UPLOAD_MB" | "TRASH_DAYS">

export function isPublicPath(pathname: string): boolean {
  return pathname === "/api/upload" || pathname.startsWith("/f/") || pathname.startsWith("/d/")
}

const NO_STORE = { "Cache-Control": "no-store" }

/** ShareX reads `{json:error}` from failed uploads, so errors are a flat message. */
function uploadError(
  status: number,
  message: string,
  headers: Record<string, string> = {}
): Response {
  return Response.json({ error: message }, { status, headers: { ...NO_STORE, ...headers } })
}

function maxUploadBytes(env: PublicEnv): number {
  const mb = Number(env.MAX_UPLOAD_MB)
  return (Number.isFinite(mb) && mb > 0 ? mb : 100) * 1024 * 1024
}

/** A file name fit to show and to put in a Content-Disposition header. */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? ""
  // Control characters (below U+0020, and DEL) have no place in a file name.
  const clean = Array.from(base)
    .filter((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) !== 0x7f)
    .join("")
    .trim()
    .slice(0, 255)
  return clean || "upload"
}

async function upload(request: Request, env: PublicEnv): Promise<Response> {
  const auth = request.headers.get("Authorization") ?? ""
  const match = /^Bearer\s+(\S+)$/i.exec(auth)
  const device = match ? await findDeviceByToken(env.DB, match[1]!) : null
  if (!device) {
    return uploadError(
      401,
      "Missing or unknown upload token. Download a new config for this device.",
      {
        "WWW-Authenticate": "Bearer",
      }
    )
  }

  const limit = maxUploadBytes(env)
  const declared = Number(request.headers.get("Content-Length") ?? "0")
  if (declared > limit + 64 * 1024) {
    return uploadError(413, `Files are limited to ${env.MAX_UPLOAD_MB} MB.`)
  }

  let file: unknown
  try {
    file = (await request.formData()).get("file")
  } catch {
    return uploadError(400, "Send the file as multipart/form-data, in a field named “file”.")
  }
  if (!(file instanceof File)) {
    return uploadError(400, "Send the file as multipart/form-data, in a field named “file”.")
  }
  if (file.size > limit) return uploadError(413, `Files are limited to ${env.MAX_UPLOAD_MB} MB.`)
  if (file.size === 0) return uploadError(400, "The file is empty.")

  const name = cleanFileName(file.name)
  const ext = extensionOf(name)
  const contentType = resolveContentType(file.type, ext)
  const kind = kindOf(contentType)

  const { id, deleteToken } = await insertFile(env.DB, {
    deviceId: device.id,
    name,
    ext,
    contentType,
    kind,
    size: file.size,
  })
  try {
    await env.FILES.put(objectKey(id), file, {
      httpMetadata: { contentType },
      customMetadata: { name },
    })
  } catch (error) {
    await env.DB.prepare("DELETE FROM files WHERE id = ?").bind(id).run()
    throw error
  }
  await env.DB.prepare("UPDATE devices SET last_upload_at = ? WHERE id = ?")
    .bind(Date.now(), device.id)
    .run()

  const origin = publicOrigin(env, new URL(request.url))
  const url = fileUrl(origin, { id, ext })
  return Response.json(
    {
      url,
      thumbnail_url: kind === "image" ? url : "",
      deletion_url: `${origin}/d/${id}/${deleteToken}`,
      id,
      name,
      size: file.size,
      content_type: contentType,
    },
    { status: 201, headers: NO_STORE }
  )
}

/**
 * Uploaded content is untrusted. Whatever it is, the browser renders it in a
 * sandbox, a unique opaque origin with no script, so a hostile HTML or SVG file
 * cannot act as this site even when both hosts are the same. PDFs are the one
 * exception: browsers refuse to run their viewers in a sandbox, and a PDF viewer
 * does not run the document's script against this origin.
 */
const SANDBOX_CSP =
  "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'"

function contentDisposition(kind: "inline" | "attachment", name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

/**
 * A single byte range from a Range header: `bytes=a-b`, `bytes=a-` or
 * `bytes=-n`. Anything else, multiple ranges included, is ignored and the whole
 * file is served, which RFC 9110 allows.
 */
export function parseRange(header: string | null): R2Range | undefined {
  const match = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null
  if (!match) return undefined
  const [, start, end] = match
  if (start === "" && end === "") return undefined
  if (start === "") return Number(end) > 0 ? { suffix: Number(end) } : undefined
  const offset = Number(start)
  if (end === "") return { offset }
  if (Number(end) < offset) return undefined
  return { offset, length: Number(end) - offset + 1 }
}

/** The Content-Range for a range already accepted by R2, clamped to the object's size. */
export function contentRange(range: R2Range, size: number): string {
  let offset: number
  let length: number
  if ("suffix" in range) {
    length = Math.min(range.suffix, size)
    offset = size - length
  } else {
    offset = range.offset ?? 0
    length = Math.min(range.length ?? size - offset, size - offset)
  }
  return `bytes ${offset}-${offset + length - 1}/${size}`
}

/**
 * Streams a file. The public route serves live files only; the console's
 * preview route (`includeTrashed`) also serves trashed ones, always sandboxed.
 */
export async function serveFile(
  request: Request,
  env: Pick<PublicEnv, "DB" | "FILES">,
  name: string,
  { includeTrashed = false }: { includeTrashed?: boolean } = {}
): Promise<Response> {
  const id = name.split(".")[0] ?? ""
  if (!fileIdSchema.safeParse(id).success) return notFound()
  const record = await findFile(env.DB, id)
  if (!record || (record.deletedAt !== null && !includeTrashed)) return notFound()

  const range = parseRange(request.headers.get("Range"))
  let object: R2Object | R2ObjectBody | null
  try {
    object = await env.FILES.get(objectKey(id), {
      onlyIf: request.headers,
      ...(range ? { range } : {}),
    })
  } catch {
    // An unsatisfiable range.
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */*" } })
  }
  if (!object) return notFound()

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set("ETag", object.httpEtag)
  headers.set("Accept-Ranges", "bytes")
  headers.set("Cache-Control", "public, max-age=86400")
  headers.set("X-Content-Type-Options", "nosniff")
  headers.set("Referrer-Policy", "no-referrer")
  headers.set("Cross-Origin-Resource-Policy", "cross-origin")
  const type = headers.get("Content-Type") ?? "application/octet-stream"
  if (type !== "application/pdf" || includeTrashed) {
    headers.set("Content-Security-Policy", SANDBOX_CSP)
  }
  if (includeTrashed) headers.set("Cache-Control", "private, max-age=300")
  const fileName = record.name
  const download = new URL(request.url).searchParams.has("download")
  headers.set(
    "Content-Disposition",
    contentDisposition(download ? "attachment" : "inline", fileName)
  )

  if (!("body" in object)) return new Response(null, { status: 304, headers })

  if (range) headers.set("Content-Range", contentRange(range, object.size))
  return new Response(request.method === "HEAD" ? null : object.body, {
    status: range ? 206 : 200,
    headers,
  })
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  )

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 32rem; margin: 15vh auto; padding: 0 1.25rem; }
  h1 { font-size: 1.25rem; margin: 0 0 .5rem; }
  p { margin: 0 0 1rem; opacity: .8; overflow-wrap: anywhere; }
  button { font: inherit; padding: .5rem 1rem; border-radius: .5rem; border: 0; cursor: pointer;
           background: #dc2626; color: #fff; }
</style>
</head>
<body>${body}</body>
</html>`
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  })
}

const notFound = () =>
  page("Not found", "<h1>Not found</h1><p>There is nothing at this address.</p>", 404)

/**
 * ShareX's deletion links are opened in a browser, so GET only asks; the
 * button POSTs back to the same address. Link previewers and prefetchers, which
 * only GET, can never delete a file.
 */
async function deletion(
  request: Request,
  env: PublicEnv,
  id: string,
  secret: string
): Promise<Response> {
  const gone = () =>
    page("File not found", "<h1>File not found</h1><p>It may already have been deleted.</p>", 404)
  if (!fileIdSchema.safeParse(id).success || !/^[A-Za-z0-9]{1,64}$/.test(secret)) return gone()
  const file = await findFile(env.DB, id)
  if (!file || file.deletedAt !== null || (await sha256(secret)) !== file.deleteTokenHash) {
    return gone()
  }

  const days = trashDays(env)
  if (request.method === "POST") {
    await trashFiles(env.DB, [file.id])
    return page(
      "Deleted",
      `<h1>Deleted</h1><p>${escapeHtml(file.name)} no longer loads. It stays in the trash for ${days} days, then it is gone for good.</p>`
    )
  }
  return page(
    "Delete file?",
    `<h1>Delete this file?</h1><p>${escapeHtml(file.name)} stops loading at once, and is deleted for good after ${days} days in the trash.</p>
<form method="post"><button type="submit">Delete</button></form>`
  )
}

export async function handlePublic(request: Request, env: PublicEnv): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method

  if (path === "/api/upload") {
    if (method !== "POST") return uploadError(405, "Upload with POST.", { Allow: "POST" })
    return upload(request, env)
  }

  const file = /^\/f\/([^/]+)$/.exec(path)
  if (file) {
    if (method !== "GET" && method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } })
    }
    return serveFile(request, env, file[1]!)
  }

  const del = /^\/d\/([^/]+)\/([^/]+)$/.exec(path)
  if (del) {
    if (method !== "GET" && method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } })
    }
    return deletion(request, env, del[1]!, del[2]!)
  }

  return notFound()
}
