import { describe, expect, it } from "vite-plus/test"
import { maxUploadMb, missingSettings, setupPage, trashDays } from "@/server/settings"

describe("settings", () => {
  it("lists what a fresh deploy is missing, in setup order", () => {
    expect(missingSettings({})).toEqual([
      "PUBLIC_HOST",
      "CONSOLE_HOST",
      "ACCESS_TEAM",
      "ACCESS_AUD",
    ])
    expect(
      missingSettings({
        PUBLIC_HOST: "i.example.com",
        CONSOLE_HOST: " ",
        ACCESS_TEAM: "not a team!",
        ACCESS_AUD: "aud",
      })
    ).toEqual(["CONSOLE_HOST", "ACCESS_TEAM"])
    expect(
      missingSettings({
        PUBLIC_HOST: "i.example.com",
        CONSOLE_HOST: "i.example.com",
        ACCESS_TEAM: "team",
        ACCESS_AUD: "aud",
      })
    ).toEqual([])
  })

  it("falls back to defaults for the optional ones", () => {
    expect(maxUploadMb({})).toBe(100)
    expect(maxUploadMb({ MAX_UPLOAD_MB: "200" })).toBe(200)
    expect(maxUploadMb({ MAX_UPLOAD_MB: "lots" })).toBe(100)
    expect(trashDays({})).toBe(30)
    expect(trashDays({ TRASH_DAYS: "7" })).toBe(7)
    expect(trashDays({ TRASH_DAYS: "0" })).toBe(30)
  })

  it("names missing settings on the setup page, and nothing else", async () => {
    const response = setupPage(["ACCESS_AUD"])
    expect(response.status).toBe(503)
    const html = await response.text()
    expect(html).toContain("<code>ACCESS_AUD</code>")
    expect(html).not.toContain("<code>PUBLIC_HOST</code>:")
  })
})
