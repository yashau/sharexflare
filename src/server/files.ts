/**
 * Uploaded files: metadata in D1, bytes in R2 under `files/<id>`.
 *
 * Deleting from the console or with a ShareX deletion link moves a file to the
 * trash: it stops being served at once, and can be restored until it is purged
 * (by hand, or TRASH_DAYS later by the daily cron). Only purging removes bytes.
 */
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
  /** When it was moved to the trash; null while it is live. */
  deletedAt: number | null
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
  deleted_at: number | null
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
  deletedAt: row.deleted_at,
})

export interface FileQuery {
  /** List the trash instead of live files. */
  trash?: boolean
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
  const where: Array<string> = [query.trash ? "f.deleted_at IS NOT NULL" : "f.deleted_at IS NULL"]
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
  const whereSql = `WHERE ${where.join(" AND ")}`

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
              d.name AS device_name, f.deleted_at
       FROM files f LEFT JOIN devices d ON d.id = f.device_id
       ${whereSql}
       ORDER BY ${ORDER[query.sort]}
       LIMIT ? OFFSET ?`
    )
    .bind(...params, query.perPage, (page - 1) * query.perPage)
    .all<FileRow>()

  return { items: results.map(toFile), total, totalBytes: totals?.bytes ?? 0, page, pageCount }
}

/** D1 caps bound parameters per statement; stay well below it. */
const CHUNK = 90

function chunks<T>(items: ReadonlyArray<T>, size = CHUNK): Array<Array<T>> {
  const out: Array<Array<T>> = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

const placeholders = (ids: ReadonlyArray<string>) => ids.map(() => "?").join(", ")

/** Moves live files to the trash. Returns how many moved. */
export async function trashFiles(db: D1Database, ids: ReadonlyArray<string>): Promise<number> {
  const now = Date.now()
  let moved = 0
  for (const part of chunks(ids)) {
    const result = await db
      .prepare(
        `UPDATE files SET deleted_at = ? WHERE deleted_at IS NULL AND id IN (${placeholders(part)})`
      )
      .bind(now, ...part)
      .run()
    moved += result.meta.changes
  }
  return moved
}

/** Brings trashed files back. Returns how many came back. */
export async function restoreFiles(db: D1Database, ids: ReadonlyArray<string>): Promise<number> {
  let restored = 0
  for (const part of chunks(ids)) {
    const result = await db
      .prepare(
        `UPDATE files SET deleted_at = NULL WHERE deleted_at IS NOT NULL AND id IN (${placeholders(part)})`
      )
      .bind(...part)
      .run()
    restored += result.meta.changes
  }
  return restored
}

/**
 * Deletes files for good, bytes first: an object without a row would be
 * invisible and never cleaned up, while a row without an object is still in
 * the trash and the next purge finishes it.
 */
async function purge(db: D1Database, bucket: R2Bucket, ids: ReadonlyArray<string>) {
  if (ids.length === 0) return 0
  let purged = 0
  for (const part of chunks(ids)) {
    await bucket.delete(part.map(objectKey))
    const result = await db
      .prepare(`DELETE FROM files WHERE id IN (${placeholders(part)})`)
      .bind(...part)
      .run()
    purged += result.meta.changes
  }
  return purged
}

/** Deletes trashed files for good. Live files among `ids` are left alone. */
export async function purgeFiles(
  db: D1Database,
  bucket: R2Bucket,
  ids: ReadonlyArray<string>
): Promise<number> {
  const trashed: Array<string> = []
  for (const part of chunks(ids)) {
    const { results } = await db
      .prepare(
        `SELECT id FROM files WHERE deleted_at IS NOT NULL AND id IN (${placeholders(part)})`
      )
      .bind(...part)
      .all<{ id: string }>()
    trashed.push(...results.map((r) => r.id))
  }
  return purge(db, bucket, trashed)
}

/** Deletes trashed files for good: all of them, or those trashed before `before`. */
export async function purgeTrash(
  db: D1Database,
  bucket: R2Bucket,
  before?: number
): Promise<number> {
  let purged = 0
  for (;;) {
    const { results } = await db
      .prepare(
        `SELECT id FROM files WHERE deleted_at IS NOT NULL AND deleted_at < ? ORDER BY deleted_at LIMIT 1000`
      )
      .bind(before ?? Number.MAX_SAFE_INTEGER)
      .all<{ id: string }>()
    if (results.length === 0) return purged
    purged += await purge(
      db,
      bucket,
      results.map((r) => r.id)
    )
  }
}

/** For the daily cron: empties what has been in the trash longer than `days`. */
export function purgeExpiredTrash(
  db: D1Database,
  bucket: R2Bucket,
  days: number,
  now = Date.now()
) {
  return purgeTrash(db, bucket, now - days * 24 * 60 * 60 * 1000)
}

export function trashDays(env: { TRASH_DAYS?: string }): number {
  const days = Number(env.TRASH_DAYS)
  return Number.isFinite(days) && days >= 1 ? Math.floor(days) : 30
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

export interface FileRecord {
  id: string
  name: string
  contentType: string
  deleteTokenHash: string
  deletedAt: number | null
}

export async function findFile(db: D1Database, id: string): Promise<FileRecord | null> {
  const row = await db
    .prepare("SELECT id, name, content_type, delete_token_hash, deleted_at FROM files WHERE id = ?")
    .bind(id)
    .first<{
      id: string
      name: string
      content_type: string
      delete_token_hash: string
      deleted_at: number | null
    }>()
  return row
    ? {
        id: row.id,
        name: row.name,
        contentType: row.content_type,
        deleteTokenHash: row.delete_token_hash,
        deletedAt: row.deleted_at,
      }
    : null
}
