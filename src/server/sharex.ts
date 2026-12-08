/**
 * A ShareX custom uploader (.sxcu). ShareX imports it from File > Import or by
 * opening the file, and then uses it for images, text and files alike.
 *
 * Reference: https://getsharex.com/docs/custom-uploader
 */
export interface SxcuInput {
  origin: string
  deviceName: string
  token: string
}

export function buildSxcu({ origin, deviceName, token }: SxcuInput) {
  return {
    Version: "17.0.0",
    Name: `sharexflare (${deviceName})`,
    DestinationType: "ImageUploader, TextUploader, FileUploader",
    RequestMethod: "POST",
    RequestURL: `${origin}/api/upload`,
    Headers: { Authorization: `Bearer ${token}` },
    Body: "MultipartFormData",
    FileFormName: "file",
    URL: "{json:url}",
    ThumbnailURL: "{json:thumbnail_url}",
    DeletionURL: "{json:deletion_url}",
    ErrorMessage: "{json:error}",
  }
}

/** A safe, recognisable file name for the download, e.g. `sharexflare-work-laptop.sxcu`. */
export function sxcuFileName(deviceName: string): string {
  const slug = deviceName
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
  return `sharexflare${slug ? `-${slug}` : ""}.sxcu`
}

export interface SxcuDownload {
  fileName: string
  /** The .sxcu file's contents, pretty-printed JSON. */
  contents: string
}

export function sxcuDownload(input: SxcuInput): SxcuDownload {
  return {
    fileName: sxcuFileName(input.deviceName),
    contents: `${JSON.stringify(buildSxcu(input), null, 2)}\n`,
  }
}
