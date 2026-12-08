import { z } from "zod"
import { FILE_KINDS } from "./file-kind"
import { DATE_PATTERN } from "./time"

export const PER_PAGE_OPTIONS = [24, 48, 96] as const
export const FILE_SORTS = ["newest", "oldest", "largest", "smallest", "name"] as const
export type FileSort = (typeof FILE_SORTS)[number]
export const FILE_VIEWS = ["grid", "list"] as const

/** "all", "none" (files whose device was deleted), or a device id. */
export const deviceFilterSchema = z.union([z.literal("all"), z.literal("none"), z.uuid()])

const dateSchema = z.string().regex(DATE_PATTERN)

/**
 * The gallery's search params. Anything malformed falls back to its default
 * rather than failing, since these come from a URL anyone can edit.
 */
export const filesSearchSchema = z.object({
  q: z.string().trim().max(200).optional().catch(undefined),
  kinds: z.array(z.enum(FILE_KINDS)).max(FILE_KINDS.length).optional().catch(undefined),
  device: deviceFilterSchema.default("all").catch("all"),
  from: dateSchema.optional().catch(undefined),
  to: dateSchema.optional().catch(undefined),
  sort: z.enum(FILE_SORTS).default("newest").catch("newest"),
  view: z.enum(FILE_VIEWS).default("grid").catch("grid"),
  page: z.number().int().min(1).max(100_000).default(1).catch(1),
  perPage: z
    .union(PER_PAGE_OPTIONS.map((n) => z.literal(n)))
    .default(24)
    .catch(24),
})

export type FilesSearch = z.infer<typeof filesSearchSchema>

export const fileIdSchema = z.string().regex(/^[A-Za-z0-9]{1,32}$/)

export const deviceNameSchema = z
  .string()
  .trim()
  .min(1, "Give the device a name.")
  .max(64, "Names are limited to 64 characters.")

export const deviceIdSchema = z.uuid()

/** Left out of the URL when they hold these values. */
export const FILES_SEARCH_DEFAULTS = {
  device: "all",
  sort: "newest",
  view: "grid",
  page: 1,
  perPage: 24,
} as const
