import type { FileItem } from "@/server/files"

export const fileUrl = (origin: string, file: Pick<FileItem, "id" | "ext">) =>
  `${origin}/f/${file.id}${file.ext}`

export const downloadUrl = (origin: string, file: Pick<FileItem, "id" | "ext">) =>
  `${fileUrl(origin, file)}?download`
