/** What sort of file an upload is, decided once at upload time and stored with it. */

export const FILE_KINDS = [
  "image",
  "video",
  "audio",
  "text",
  "document",
  "archive",
  "other",
] as const
export type FileKind = (typeof FILE_KINDS)[number]

export const KIND_LABELS: Record<FileKind, string> = {
  image: "Images",
  video: "Videos",
  audio: "Audio",
  text: "Text & code",
  document: "Documents",
  archive: "Archives",
  other: "Other",
}

const TYPES_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".opus": "audio/opus",
  ".txt": "text/plain",
  ".log": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".xml": "application/xml",
  ".html": "text/html",
  ".htm": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".ts": "text/plain",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".zip": "application/zip",
  ".7z": "application/x-7z-compressed",
  ".rar": "application/vnd.rar",
  ".gz": "application/gzip",
  ".tar": "application/x-tar",
}

const TEXT_TYPES = new Set([
  "application/json",
  "application/xml",
  "application/javascript",
  "application/x-sh",
  "application/yaml",
])

const DOCUMENT_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/rtf",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/vnd.oasis.opendocument.presentation",
])

const ARCHIVE_TYPES = new Set([
  "application/zip",
  "application/x-zip-compressed",
  "application/x-7z-compressed",
  "application/vnd.rar",
  "application/x-rar-compressed",
  "application/gzip",
  "application/x-gzip",
  "application/x-tar",
  "application/x-bzip2",
  "application/x-xz",
  "application/zstd",
])

/** A file name's extension, lower-cased with its dot, or "" when it has none worth keeping. */
export function extensionOf(name: string): string {
  const match = /\.([a-z0-9]{1,10})$/i.exec(name)
  return match ? `.${match[1]!.toLowerCase()}` : ""
}

/**
 * The type to store and serve a file as. What the uploader claimed wins unless
 * it is missing or the generic octet-stream, in which case the extension decides.
 */
export function resolveContentType(claimed: string, ext: string): string {
  const type = claimed.split(";")[0]!.trim().toLowerCase()
  if (/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(type) && type !== "application/octet-stream") return type
  return TYPES_BY_EXT[ext] ?? "application/octet-stream"
}

export function kindOf(contentType: string): FileKind {
  const [top] = contentType.split("/")
  if (top === "image") return "image"
  if (top === "video") return "video"
  if (top === "audio") return "audio"
  if (top === "text" || TEXT_TYPES.has(contentType)) return "text"
  if (
    DOCUMENT_TYPES.has(contentType) ||
    contentType.startsWith("application/vnd.openxmlformats-officedocument.") ||
    contentType.startsWith("application/vnd.ms-")
  ) {
    return "document"
  }
  if (ARCHIVE_TYPES.has(contentType)) return "archive"
  return "other"
}

/** Browsers can show these in an <img>. TIFF and BMP mostly cannot, or not everywhere. */
export function isPreviewableImage(contentType: string): boolean {
  return [
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/avif",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon",
  ].includes(contentType)
}

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const

export function formatBytes(bytes: number): string {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  return `${value.toFixed(digits)} ${UNITS[unit]}`
}
