import { describe, expect, it } from "vite-plus/test"
import { createDevice, findDeviceByToken, listDevices, renameDevice } from "@/server/devices"
import { sha256 } from "@/server/crypto"
import { setupBindings } from "../helpers/bindings"

const bindings = setupBindings()

describe("devices", () => {
  it("keeps only a hash and the last four characters of the token", async () => {
    const { device, token } = await createDevice(bindings.db, "Laptop", "me@example.com")
    expect(token).toMatch(/^sxf_\w{40}$/)
    expect(device.tokenHint).toBe(token.slice(-4))
    const row = await bindings.db
      .prepare("SELECT * FROM devices WHERE id = ?")
      .bind(device.id)
      .first<Record<string, unknown>>()
    expect(Object.values(row!)).not.toContain(token)
    expect(row!.token_hash).toBe(await sha256(token))
    expect(await findDeviceByToken(bindings.db, token)).toMatchObject({ id: device.id })
  })

  it("refuses a second device with the same name, in any case", async () => {
    await createDevice(bindings.db, "Laptop", "me@example.com")
    await expect(createDevice(bindings.db, "laptop", "me@example.com")).rejects.toThrow(
      /already exists/
    )
    const { device } = await createDevice(bindings.db, "Desktop", "me@example.com")
    await expect(renameDevice(bindings.db, device.id, "LAPTOP")).rejects.toThrow(/already exists/)
  })

  it("renames and lists by name", async () => {
    const { device } = await createDevice(bindings.db, "zeta", "me@example.com")
    await createDevice(bindings.db, "Alpha", "me@example.com")
    await renameDevice(bindings.db, device.id, "beta")
    expect((await listDevices(bindings.db)).map((d) => d.name)).toEqual(["Alpha", "beta"])
  })

  it("reports a missing device", async () => {
    await expect(renameDevice(bindings.db, crypto.randomUUID(), "x")).rejects.toThrow(
      /does not exist/
    )
  })
})
