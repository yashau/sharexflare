import { describe, expect, it } from "vite-plus/test"
import { extensionOf, formatBytes, kindOf, resolveContentType } from "@/lib/file-kind"
import { buildSxcu, sxcuFileName } from "@/server/sharex"

describe("file kinds", () => {
  it("takes the claimed type, falling back to the extension", () => {
    expect(resolveContentType("image/png", ".png")).toBe("image/png")
    expect(resolveContentType("", ".jpg")).toBe("image/jpeg")
    expect(resolveContentType("application/octet-stream", ".mp4")).toBe("video/mp4")
    expect(resolveContentType("text/plain; charset=utf-8", ".txt")).toBe("text/plain")
    expect(resolveContentType("garbage", ".xyz")).toBe("application/octet-stream")
  })

  it("classifies types", () => {
    expect(kindOf("image/webp")).toBe("image")
    expect(kindOf("video/webm")).toBe("video")
    expect(kindOf("application/json")).toBe("text")
    expect(kindOf("application/pdf")).toBe("document")
    expect(kindOf("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(
      "document"
    )
    expect(kindOf("application/zip")).toBe("archive")
    expect(kindOf("application/octet-stream")).toBe("other")
  })

  it("reads extensions", () => {
    expect(extensionOf("Shot.PNG")).toBe(".png")
    expect(extensionOf("archive.tar.gz")).toBe(".gz")
    expect(extensionOf("README")).toBe("")
    expect(extensionOf("weird.ext with space")).toBe("")
  })

  it("formats sizes", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(1536)).toBe("1.5 KB")
    expect(formatBytes(150 * 1024 * 1024)).toBe("150 MB")
  })
})

describe("sxcu", () => {
  it("builds a ShareX custom uploader", () => {
    const sxcu = buildSxcu({
      origin: "https://i.example.com",
      deviceName: "Laptop",
      token: "sxf_x",
    })
    expect(sxcu).toMatchObject({
      RequestMethod: "POST",
      RequestURL: "https://i.example.com/api/upload",
      Headers: { Authorization: "Bearer sxf_x" },
      Body: "MultipartFormData",
      FileFormName: "file",
      URL: "{json:url}",
      DeletionURL: "{json:deletion_url}",
    })
    expect(sxcu.DestinationType).toContain("ImageUploader")
  })

  it("names the file after the device", () => {
    expect(sxcuFileName("Work Laptop #2")).toBe("sharexflare-work-laptop-2.sxcu")
    expect(sxcuFileName("💻")).toBe("sharexflare.sxcu")
  })
})
