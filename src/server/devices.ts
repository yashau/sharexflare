/**
 * Devices: one per ShareX install. A device uploads with a bearer token that
 * only ever exists in its .sxcu file; the database keeps a SHA-256 of it and
 * its last four characters, so a lost token cannot be recovered, only replaced.
 */
import { newDeviceId, newUploadToken, sha256 } from "./crypto"
import { AppError } from "./errors"
import { objectKey } from "./storage"

export interface Device {
  id: string
  name: string
  tokenHint: string
  tokenIssuedAt: number
  createdAt: number
  createdBy: string
  lastUploadAt: number | null
  fileCount: number
  totalBytes: number
}

interface DeviceRow {
  id: string
  name: string
  token_hint: string
  token_issued_at: number
  created_at: number
  created_by: string
  last_upload_at: number | null
  file_count: number
  total_bytes: number
}

const toDevice = (row: DeviceRow): Device => ({
  id: row.id,
  name: row.name,
  tokenHint: row.token_hint,
  tokenIssuedAt: row.token_issued_at,
  createdAt: row.created_at,
  createdBy: row.created_by,
  lastUploadAt: row.last_upload_at,
  fileCount: row.file_count,
  totalBytes: row.total_bytes,
})

const SELECT_DEVICE = `
  SELECT d.id, d.name, d.token_hint, d.token_issued_at, d.created_at, d.created_by,
         d.last_upload_at, COUNT(f.id) AS file_count, COALESCE(SUM(f.size), 0) AS total_bytes
  FROM devices d LEFT JOIN files f ON f.device_id = d.id`

const deviceNotFound = () => new AppError(404, "NOT_FOUND", "That device does not exist.")
const nameTaken = (name: string) =>
  new AppError(409, "CONFLICT", `A device named “${name}” already exists.`)

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message)
}

async function issueToken() {
  const token = newUploadToken()
  return { token, hash: await sha256(token), hint: token.slice(-4) }
}

export async function listDevices(db: D1Database): Promise<Array<Device>> {
  const { results } = await db
    .prepare(`${SELECT_DEVICE} GROUP BY d.id ORDER BY d.name COLLATE NOCASE`)
    .all<DeviceRow>()
  return results.map(toDevice)
}

export async function getDevice(db: D1Database, id: string): Promise<Device> {
  const row = await db
    .prepare(`${SELECT_DEVICE} WHERE d.id = ? GROUP BY d.id`)
    .bind(id)
    .first<DeviceRow>()
  if (!row) throw deviceNotFound()
  return toDevice(row)
}

/** Creates a device and returns it with its upload token, which is not kept. */
export async function createDevice(
  db: D1Database,
  name: string,
  createdBy: string
): Promise<{ device: Device; token: string }> {
  const id = newDeviceId()
  const now = Date.now()
  const { token, hash, hint } = await issueToken()
  try {
    await db
      .prepare(
        `INSERT INTO devices (id, name, token_hash, token_hint, token_issued_at, created_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, name, hash, hint, now, now, createdBy)
      .run()
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken(name)
    throw error
  }
  return { device: await getDevice(db, id), token }
}

export async function renameDevice(db: D1Database, id: string, name: string): Promise<Device> {
  try {
    const result = await db.prepare("UPDATE devices SET name = ? WHERE id = ?").bind(name, id).run()
    if (result.meta.changes === 0) throw deviceNotFound()
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken(name)
    throw error
  }
  return getDevice(db, id)
}

/** Replaces a device's token. The old one stops working at once. */
export async function rotateDeviceToken(
  db: D1Database,
  id: string
): Promise<{ device: Device; token: string }> {
  const { token, hash, hint } = await issueToken()
  const result = await db
    .prepare("UPDATE devices SET token_hash = ?, token_hint = ?, token_issued_at = ? WHERE id = ?")
    .bind(hash, hint, Date.now(), id)
    .run()
  if (result.meta.changes === 0) throw deviceNotFound()
  return { device: await getDevice(db, id), token }
}

/**
 * Deletes a device. Its files are kept (shown as from a deleted device) unless
 * `deleteFiles` is set, in which case they are removed from R2 and D1 first.
 */
export async function deleteDevice(
  db: D1Database,
  bucket: R2Bucket,
  id: string,
  deleteFiles: boolean
): Promise<{ deletedFiles: number }> {
  await getDevice(db, id)
  let deletedFiles = 0
  if (deleteFiles) {
    // R2 deletes up to 1000 keys per call.
    for (;;) {
      const { results } = await db
        .prepare("SELECT id FROM files WHERE device_id = ? LIMIT 1000")
        .bind(id)
        .all<{ id: string }>()
      if (results.length === 0) break
      const ids = results.map((r) => r.id)
      await bucket.delete(ids.map(objectKey))
      await db.batch(ids.map((fileId) => db.prepare("DELETE FROM files WHERE id = ?").bind(fileId)))
      deletedFiles += ids.length
    }
  }
  await db.prepare("DELETE FROM devices WHERE id = ?").bind(id).run()
  return { deletedFiles }
}

export async function findDeviceByToken(
  db: D1Database,
  token: string
): Promise<{ id: string; name: string } | null> {
  return db
    .prepare("SELECT id, name FROM devices WHERE token_hash = ?")
    .bind(await sha256(token))
    .first<{ id: string; name: string }>()
}
