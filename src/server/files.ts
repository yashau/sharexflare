/** Uploaded files: metadata in D1, bytes in R2 under `files/<id>`. */
import type { FileKind } from "@/lib/file-kind"
import type { FileSort } from "@/lib/schemas"
import { newDeleteToken, newFileId, sha256 } from "./crypto"
import { AppError } from "./errors"
import { objectKey } from "./storage"

export interface FileItem {
  id: string
  name: string
  ext: string
  contentType: string
  kind: FileKind
  size: number
  createdAt: number
  deviceId: string | null
  deviceName: string | null
}

interface FileRow {
  id: string
  name: string
  ext: string
  content_type: string
  kind: FileKind
  size: number
  created_at: number
  device_id: string | null
  device_name: string | null
}

const toFile = (row: FileRow): FileItem => ({
  id: row.id,
  name: row.name,
  ext: row.ext,
  contentType: row.content_type,
  kind: row.kind,
  size: row.size,
  createdAt: row.created_at,
  deviceId: row.device_id,
  deviceName: row.device_name,
})

export interface FileQuery {
  q?: string
  kinds?: ReadonlyArray<FileKind>
  /** "all", "none" (files whose device was deleted), or a device id. */
  device: string
  /** Inclusive lower bound, epoch ms. */
  from?: number
  /** Exclusive upper bound, epoch ms. */
  to?: number
  sort: FileSort
  page: number
  perPage: number
}

export interface FilePage {
  items: Array<FileItem>
  /** Files matching the filters, across every page. */
  total: number
  totalBytes: number
  /** The page actually returned: the one asked for, or the last one if that was past the end. */
  page: number
  pageCount: number
}

const ORDER: Record<FileSort, string> = {
  newest: "f.created_at DESC, f.id DESC",
  oldest: "f.created_at ASC, f.id ASC",
  largest: "f.size DESC, f.created_at DESC",
  smallest: "f.size ASC, f.created_at DESC",
  name: "f.name COLLATE NOCASE ASC, f.created_at DESC",
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`)

export async function listFiles(db: D1Database, query: FileQuery): Promise<FilePage> {
  const where: Array<string> = []
  const params: Array<string | number> = []

  const q = query.q?.trim()
  if (q) {
    where.push("(f.name LIKE ? ESCAPE '\\' OR f.id = ?)")
    params.push(`%${escapeLike(q)}%`, q)
  }
  if (query.kinds && query.kinds.length > 0) {
    where.push(`f.kind IN (${query.kinds.map(() => "?").join(", ")})`)
    params.push(...query.kinds)
  }
  if (query.device === "none") {
    where.push("f.device_id IS NULL")
  } else if (query.device !== "all") {
    where.push("f.device_id = ?")
    params.push(query.device)
  }
  if (query.from !== undefined) {
    where.push("f.created_at >= ?")
    params.push(query.from)
  }
  if (query.to !== undefined) {
    where.push("f.created_at < ?")
    params.push(query.to)
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""

  const totals = await db
    .prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(f.size), 0) AS bytes FROM files f ${whereSql}`)
    .bind(...params)
    .first<{ total: number; bytes: number }>()
  const total = totals?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / query.perPage))
  const page = Math.min(query.page, pageCount)

  const { results } = await db
    .prepare(
      `SELECT f.id, f.name, f.ext, f.content_type, f.kind, f.size, f.created_at, f.device_id,
              d.name AS device_name
       FROM files f LEFT JOIN devices d ON d.id = f.device_id
       ${whereSql}
       ORDER BY ${ORDER[query.sort]}
       LIMIT ? OFFSET ?`
    )
    .bind(...params, query.perPage, (page - 1) * query.perPage)
    .all<FileRow>()

  return { items: results.map(toFile), total, totalBytes: totals?.bytes ?? 0, page, pageCount }
}

/** Deletes files from R2 and D1. Ids that do not exist are ignored. */
export async function deleteFiles(
  db: D1Database,
  bucket: R2Bucket,
  ids: ReadonlyArray<string>
): Promise<{ deleted: number }> {
  if (ids.length === 0) return { deleted: 0 }
  // Bytes first: a row without an object would be a broken tile, an object
  // without a row would be invisible and never cleaned up. Either way, retrying
  // the delete finishes the job.
  await bucket.delete(ids.map(objectKey))
  const results = await db.batch(
    ids.map((id) => db.prepare("DELETE FROM files WHERE id = ?").bind(id))
  )
  return { deleted: results.reduce((n, r) => n + r.meta.changes, 0) }
}

export interface NewFile {
  deviceId: string
  name: string
  ext: string
  contentType: string
  kind: FileKind
  size: number
}

/**
 * Claims a fresh id for a file and records it. Returns the id and the secret
 * for its deletion link, which is kept only as a hash.
 */
export async function insertFile(
  db: D1Database,
  file: NewFile
): Promise<{ id: string; deleteToken: string; createdAt: number }> {
  const deleteToken = newDeleteToken()
  const hash = await sha256(deleteToken)
  const createdAt = Date.now()
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newFileId()
    try {
      await db
        .prepare(
          `INSERT INTO files (id, device_id, name, ext, content_type, kind, size, delete_token_hash, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          file.deviceId,
          file.name,
          file.ext,
          file.contentType,
          file.kind,
          file.size,
          hash,
          createdAt
        )
        .run()
      return { id, deleteToken, createdAt }
    } catch (error) {
      // An id collision: about one in 10^13 per upload, so just draw again.
      if (error instanceof Error && /UNIQUE constraint failed: files\.id/i.test(error.message))
        continue
      throw error
    }
  }
  throw new AppError(500, "INTERNAL", "Could not allocate a file id.")
}

export async function findFile(
  db: D1Database,
  id: string
): Promise<{ id: string; name: string; deleteTokenHash: string } | null> {
  const row = await db
    .prepare("SELECT id, name, delete_token_hash FROM files WHERE id = ?")
    .bind(id)
    .first<{ id: string; name: string; delete_token_hash: string }>()
  return row ? { id: row.id, name: row.name, deleteTokenHash: row.delete_token_hash } : null
}
