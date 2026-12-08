import { describe, expect, it } from "vite-plus/test"
import { createDevice } from "@/server/devices"
import type { FileQuery } from "@/server/files"
import {
  insertFile,
  listFiles,
  purgeExpiredTrash,
  purgeFiles,
  purgeTrash,
  restoreFiles,
  trashFiles,
} from "@/server/files"
import { setupBindings } from "../helpers/bindings"

const bindings = setupBindings()

const query = (patch: Partial<FileQuery> = {}): FileQuery => ({
  device: "all",
  sort: "newest",
  page: 1,
  perPage: 24,
  ...patch,
})

async function seed() {
  const { device } = await createDevice(bindings.db, "Laptop", "me@example.com")
  const add = async (name: string, kind: "image" | "text", size: number, createdAt: number) => {
    const { id } = await insertFile(bindings.db, {
      deviceId: device.id,
      name,
      ext: name.slice(name.lastIndexOf(".")),
      contentType: kind === "image" ? "image/png" : "text/plain",
      kind,
      size,
    })
    await bindings.db
      .prepare("UPDATE files SET created_at = ? WHERE id = ?")
      .bind(createdAt, id)
      .run()
    return id
  }
  const ids = [
    await add("alpha.png", "image", 300, Date.UTC(2026, 0, 1)),
    await add("beta_100%.txt", "text", 100, Date.UTC(2026, 0, 2)),
    await add("gamma.png", "image", 200, Date.UTC(2026, 0, 3)),
  ]
  return { device, ids }
}

describe("listFiles", () => {
  it("sorts", async () => {
    await seed()
    const names = async (sort: FileQuery["sort"]) =>
      (await listFiles(bindings.db, query({ sort }))).items.map((f) => f.name)
    expect(await names("newest")).toEqual(["gamma.png", "beta_100%.txt", "alpha.png"])
    expect(await names("oldest")).toEqual(["alpha.png", "beta_100%.txt", "gamma.png"])
    expect(await names("largest")).toEqual(["alpha.png", "gamma.png", "beta_100%.txt"])
    expect(await names("name")).toEqual(["alpha.png", "beta_100%.txt", "gamma.png"])
  })

  it("filters by kind, device, name and date", async () => {
    const { device } = await seed()
    expect((await listFiles(bindings.db, query({ kinds: ["text"] }))).total).toBe(1)
    expect((await listFiles(bindings.db, query({ kinds: ["text", "image"] }))).total).toBe(3)
    expect((await listFiles(bindings.db, query({ device: device.id }))).total).toBe(3)
    expect((await listFiles(bindings.db, query({ device: "none" }))).total).toBe(0)
    // LIKE wildcards in the search are literal.
    expect((await listFiles(bindings.db, query({ q: "100%" }))).total).toBe(1)
    expect((await listFiles(bindings.db, query({ q: "_" }))).total).toBe(1)
    const jan2 = await listFiles(
      bindings.db,
      query({ from: Date.UTC(2026, 0, 2), to: Date.UTC(2026, 0, 3) })
    )
    expect(jan2.items.map((f) => f.name)).toEqual(["beta_100%.txt"])
  })

  it("pages, and snaps a page past the end back to the last one", async () => {
    await seed()
    const second = await listFiles(bindings.db, query({ perPage: 2, page: 2 }))
    expect(second).toMatchObject({ total: 3, totalBytes: 600, page: 2, pageCount: 2 })
    expect(second.items).toHaveLength(1)
    const past = await listFiles(bindings.db, query({ perPage: 2, page: 9 }))
    expect(past.page).toBe(2)
  })
})

describe("trash", () => {
  it("moves files out of the listing and back", async () => {
    const { ids } = await seed()
    expect(await trashFiles(bindings.db, [ids[0]!, ids[1]!, "nope"])).toBe(2)
    // Trashing twice does not restart the clock.
    expect(await trashFiles(bindings.db, [ids[0]!])).toBe(0)
    expect((await listFiles(bindings.db, query())).total).toBe(1)
    const trash = await listFiles(bindings.db, query({ trash: true }))
    expect(trash.total).toBe(2)
    expect(trash.items.every((f) => f.deletedAt !== null)).toBe(true)

    expect(await restoreFiles(bindings.db, [ids[0]!])).toBe(1)
    expect((await listFiles(bindings.db, query())).total).toBe(2)
  })

  it("purges only trashed files, bytes and all", async () => {
    const { ids } = await seed()
    for (const id of ids) await bindings.bucket.put(`files/${id}`, "x")
    await trashFiles(bindings.db, [ids[0]!])
    // A live file among the ids is left alone.
    expect(await purgeFiles(bindings.db, bindings.bucket, [ids[0]!, ids[1]!])).toBe(1)
    expect(await bindings.bucket.head(`files/${ids[0]}`)).toBeNull()
    expect(await bindings.bucket.head(`files/${ids[1]}`)).not.toBeNull()
    expect((await listFiles(bindings.db, query())).total).toBe(2)
  })

  it("empties the trash, or what has been there too long", async () => {
    const { ids } = await seed()
    await trashFiles(bindings.db, ids)
    const day = 24 * 60 * 60 * 1000
    const now = Date.now()
    await bindings.db
      .prepare("UPDATE files SET deleted_at = ? WHERE id = ?")
      .bind(now - 31 * day, ids[0]!)
      .run()
    expect(await purgeExpiredTrash(bindings.db, bindings.bucket, 30, now)).toBe(1)
    expect((await listFiles(bindings.db, query({ trash: true }))).total).toBe(2)
    expect(await purgeTrash(bindings.db, bindings.bucket)).toBe(2)
    expect((await listFiles(bindings.db, query({ trash: true }))).total).toBe(0)
  })
})
