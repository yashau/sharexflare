import type { FileItem } from "@/server/files"

type FileRef = Pick<FileItem, "id" | "ext">

/** The public link: what ShareX copies and what people share. Live files only. */
export const fileUrl = (origin: string, file: FileRef) => `${origin}/f/${file.id}${file.ext}`

/**
 * The console's own copy, for thumbnails and previews: same-origin, behind
 * Access, and also serves files that are in the trash.
 */
export const previewUrl = (file: FileRef) => `/_file/${file.id}${file.ext}`

export const downloadUrl = (file: FileRef) => `${previewUrl(file)}?download`

const DAY = 24 * 60 * 60 * 1000

/** Whole days until a trashed file is purged, never below zero. */
export function daysLeft(deletedAt: number, trashDays: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + trashDays * DAY - now) / DAY))
}
