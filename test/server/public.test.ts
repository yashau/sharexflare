import { describe, expect, it } from "vite-plus/test"
import { createDevice, deleteDevice, listDevices, rotateDeviceToken } from "@/server/devices"
import { listFiles, trashFiles } from "@/server/files"
import { cleanFileName, contentRange, handlePublic, parseRange, serveFile } from "@/server/public"
import { PUBLIC_HOST, publicEnv, setupBindings } from "../helpers/bindings"

const bindings = setupBindings()
const env = () => publicEnv(bindings)

function uploadRequest(token: string | null, file: File | null) {
  const form = new FormData()
  if (file) form.append("file", file)
  return new Request(`https://${PUBLIC_HOST}/api/upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  })
}

const png = (name = "shot.png", bytes = 64) =>
  new File([new Uint8Array(bytes).fill(7)], name, { type: "image/png" })

interface UploadResult {
  url: string
  thumbnail_url: string
  deletion_url: string
  id: string
  error?: string
}

async function upload(token: string | null, file: File | null) {
  const response = await handlePublic(uploadRequest(token, file), env())
  return { status: response.status, body: await response.json<UploadResult>() }
}

describe("upload", () => {
  it("refuses a missing or unknown token", async () => {
    expect((await upload(null, png())).status).toBe(401)
    expect((await upload("sxf_nope", png())).status).toBe(401)
  })

  it("stores the file and answers in ShareX's terms", async () => {
    const { token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    const { status, body } = await upload(token, png("Screenshot 1.PNG"))
    expect(status).toBe(201)
    expect(body.url).toBe(`https://${PUBLIC_HOST}/f/${body.id}.png`)
    expect(body.thumbnail_url).toBe(body.url)
    expect(body.deletion_url).toMatch(new RegExp(`^https://${PUBLIC_HOST}/d/${body.id}/\\w{32}$`))

    const page = await listFiles(bindings.db, {
      device: "all",
      sort: "newest",
      page: 1,
      perPage: 24,
    })
    expect(page.total).toBe(1)
    expect(page.items[0]).toMatchObject({ name: "Screenshot 1.PNG", kind: "image", size: 64 })
    expect(page.items[0]!.deviceName).toBe("Laptop")
    expect(await bindings.bucket.head(`files/${body.id}`)).not.toBeNull()

    const [device] = await listDevices(bindings.db)
    expect(device!.lastUploadAt).not.toBeNull()
    expect(device!.fileCount).toBe(1)
  })

  it("leaves thumbnail_url empty for files that are not images", async () => {
    const { token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    const { body } = await upload(token, new File(["hi"], "notes.txt", { type: "text/plain" }))
    expect(body.thumbnail_url).toBe("")
  })

  it("refuses files over the limit, empty files and missing fields", async () => {
    const { token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    expect((await upload(token, png("big.png", 1024 * 1024 + 1))).status).toBe(413)
    expect((await upload(token, png("empty.png", 0))).status).toBe(400)
    const { status, body } = await upload(token, null)
    expect(status).toBe(400)
    expect(body.error).toMatch(/field named/)
  })

  it("stops accepting a device's old token once it is rotated", async () => {
    const { device, token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    const rotated = await rotateDeviceToken(bindings.db, device.id)
    expect(rotated.token).not.toBe(token)
    expect((await upload(token, png())).status).toBe(401)
    expect((await upload(rotated.token, png())).status).toBe(201)
  })
})

describe("serving", () => {
  it("serves the bytes sandboxed, with ranges", async () => {
    const { token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    const { body } = await upload(token, png("a.png", 100))

    const full = await handlePublic(new Request(body.url), env())
    expect(full.status).toBe(200)
    expect(full.headers.get("Content-Type")).toBe("image/png")
    expect(full.headers.get("Content-Security-Policy")).toMatch(/^sandbox;/)
    expect(full.headers.get("X-Content-Type-Options")).toBe("nosniff")
    expect(full.headers.get("Content-Disposition")).toMatch(/^inline; filename="a.png"/)
    expect((await full.arrayBuffer()).byteLength).toBe(100)

    const part = await handlePublic(
      new Request(body.url, { headers: { Range: "bytes=10-19" } }),
      env()
    )
    expect(part.status).toBe(206)
    expect(part.headers.get("Content-Range")).toBe("bytes 10-19/100")
    expect((await part.arrayBuffer()).byteLength).toBe(10)

    const download = await handlePublic(new Request(`${body.url}?download`), env())
    expect(download.headers.get("Content-Disposition")).toMatch(/^attachment;/)
  })

  it("answers 404 for unknown and malformed ids", async () => {
    for (const path of ["/f/nothere.png", "/f/..%2F..", "/", "/f/"]) {
      const response = await handlePublic(new Request(`https://${PUBLIC_HOST}${path}`), env())
      expect(response.status).toBe(404)
    }
  })
})

describe("deletion links", () => {
  it("asks on GET, trashes on POST, and needs the secret", async () => {
    const { token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    const { body } = await upload(token, png())

    const wrong = body.deletion_url.replace(/\w$/, (c) => (c === "a" ? "b" : "a"))
    expect((await handlePublic(new Request(wrong, { method: "POST" }), env())).status).toBe(404)

    const ask = await handlePublic(new Request(body.deletion_url), env())
    expect(ask.status).toBe(200)
    expect(await ask.text()).toContain('<form method="post">')
    expect((await handlePublic(new Request(body.url), env())).status).toBe(200)

    const done = await handlePublic(new Request(body.deletion_url, { method: "POST" }), env())
    expect(done.status).toBe(200)
    // Gone from the public host, kept in the trash (bytes included) until purged.
    expect((await handlePublic(new Request(body.url), env())).status).toBe(404)
    expect(await bindings.bucket.head(`files/${body.id}`)).not.toBeNull()
    const trash = await listFiles(bindings.db, {
      trash: true,
      device: "all",
      sort: "newest",
      page: 1,
      perPage: 24,
    })
    expect(trash.items.map((f) => f.id)).toEqual([body.id])
    // The link is spent.
    expect((await handlePublic(new Request(body.deletion_url), env())).status).toBe(404)
  })

  it("serves trashed files to the console preview only", async () => {
    const { token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    const { body } = await upload(token, png())
    await trashFiles(bindings.db, [body.id])
    expect((await handlePublic(new Request(body.url), env())).status).toBe(404)
    const preview = await serveFile(new Request(body.url), env(), `${body.id}.png`, {
      includeTrashed: true,
    })
    expect(preview.status).toBe(200)
    expect(preview.headers.get("Content-Security-Policy")).toMatch(/^sandbox;/)
  })
})

describe("deleting a device", () => {
  it("keeps its files unless asked to trash them", async () => {
    const a = await createDevice(bindings.db, "A", "me@example.com")
    const b = await createDevice(bindings.db, "B", "me@example.com")
    const kept = await upload(a.token, png())
    const trashed = await upload(b.token, png())

    await deleteDevice(bindings.db, a.device.id, false)
    expect((await upload(a.token, png())).status).toBe(401)
    const orphans = await listFiles(bindings.db, {
      device: "none",
      sort: "newest",
      page: 1,
      perPage: 24,
    })
    expect(orphans.items.map((f) => f.id)).toEqual([kept.body.id])

    const { trashedFiles } = await deleteDevice(bindings.db, b.device.id, true)
    expect(trashedFiles).toBe(1)
    expect((await handlePublic(new Request(trashed.body.url), env())).status).toBe(404)
    expect((await handlePublic(new Request(kept.body.url), env())).status).toBe(200)
  })
})

describe("helpers", () => {
  it("parses single byte ranges and ignores the rest", () => {
    expect(parseRange("bytes=0-9")).toEqual({ offset: 0, length: 10 })
    expect(parseRange("bytes=5-")).toEqual({ offset: 5 })
    expect(parseRange("bytes=-3")).toEqual({ suffix: 3 })
    expect(parseRange("bytes=9-2")).toBeUndefined()
    expect(parseRange("bytes=0-1,4-5")).toBeUndefined()
    expect(parseRange(null)).toBeUndefined()
    expect(contentRange({ suffix: 500 }, 100)).toBe("bytes 0-99/100")
    expect(contentRange({ offset: 90, length: 50 }, 100)).toBe("bytes 90-99/100")
  })

  it("cleans file names", () => {
    expect(cleanFileName("C:\\Users\\me\\shot.png")).toBe("shot.png")
    expect(cleanFileName("a\u0000b\nc.txt")).toBe("abc.txt")
    expect(cleanFileName("   ")).toBe("upload")
  })
})
