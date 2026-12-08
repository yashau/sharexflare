/**
 * Server functions behind the console UI. The Worker entry has already
 * verified the caller's Access JWT, so `context.identity` is always a person.
 */
import { createServerFn } from "@tanstack/react-start"
import { getCookie, getRequest } from "@tanstack/react-start/server"
import { env } from "cloudflare:workers"
import { z } from "zod"
import { deviceIdSchema, deviceNameSchema, fileIdSchema, filesSearchSchema } from "@/lib/schemas"
import { addDays, isValidTimeZone, startOfDate } from "@/lib/time"
import type { Identity } from "@/server/auth"
import {
  createDevice,
  deleteDevice,
  listDevices,
  renameDevice,
  rotateDeviceToken,
} from "@/server/devices"
import { AppError } from "@/server/errors"
import { listFiles, purgeFiles, purgeTrash, restoreFiles, trashFiles } from "@/server/files"
import { publicOrigin } from "@/server/origin"
import { maxUploadMb, trashDays } from "@/server/settings"
import { sxcuDownload } from "@/server/sharex"

export const TZ_COOKIE = "tz"

/**
 * The viewer's zone: what the browser sent with this call, else what it
 * reported last visit (the tz cookie), else where Cloudflare places the IP,
 * else UTC. Only the first server render ever needs the fallbacks.
 */
function viewerTimeZone(fromBrowser?: string): string {
  if (fromBrowser && isValidTimeZone(fromBrowser)) return fromBrowser
  const cookie = getCookie(TZ_COOKIE)
  if (cookie && isValidTimeZone(cookie)) return cookie
  const cf = (getRequest() as Request & { cf?: { timezone?: unknown } }).cf
  if (typeof cf?.timezone === "string" && isValidTimeZone(cf.timezone)) return cf.timezone
  return "UTC"
}

const origin = () => publicOrigin(env, new URL(getRequest().url))

/** Errors cross to the browser as their message only. */
async function run<T>(
  context: { identity?: Identity } | undefined,
  fn: (by: string) => Promise<T>
): Promise<T> {
  const identity = context?.identity
  // The Worker entry always sets it; a server function reached any other way is refused.
  if (!identity) throw new Error("Not signed in.")
  try {
    return await fn(identity.email)
  } catch (error) {
    if (error instanceof AppError) throw new Error(error.message)
    console.error(error)
    throw new Error("Something went wrong.")
  }
}

export const getAppInfo = createServerFn({ method: "GET" }).handler(({ context }) =>
  run(context, (user) =>
    Promise.resolve({
      user,
      publicOrigin: origin(),
      timeZone: viewerTimeZone(),
      maxUploadMb: maxUploadMb(env),
      trashDays: trashDays(env),
    })
  )
)

/* Files */

export const listFilesFn = createServerFn({ method: "GET" })
  .validator(
    filesSearchSchema
      .omit({ view: true })
      .extend({ trash: z.boolean().optional(), timeZone: z.string().max(64).optional() })
  )
  .handler(({ context, data }) =>
    run(context, () => {
      const { from, to, timeZone, ...rest } = data
      const tz = viewerTimeZone(timeZone)
      return listFiles(env.DB, {
        ...rest,
        from: from === undefined ? undefined : startOfDate(from, tz),
        // Inclusive: everything before the start of the next day.
        to: to === undefined ? undefined : startOfDate(addDays(to, 1), tz),
      })
    })
  )

const idsInput = z.object({ ids: z.array(fileIdSchema).min(1).max(1000) })

export const trashFilesFn = createServerFn({ method: "POST" })
  .validator(idsInput)
  .handler(({ context, data }) => run(context, () => trashFiles(env.DB, data.ids)))

export const restoreFilesFn = createServerFn({ method: "POST" })
  .validator(idsInput)
  .handler(({ context, data }) => run(context, () => restoreFiles(env.DB, data.ids)))

/** Deletes trashed files for good. */
export const purgeFilesFn = createServerFn({ method: "POST" })
  .validator(idsInput)
  .handler(({ context, data }) => run(context, () => purgeFiles(env.DB, env.FILES, data.ids)))

export const emptyTrashFn = createServerFn({ method: "POST" }).handler(({ context }) =>
  run(context, () => purgeTrash(env.DB, env.FILES))
)

/* Devices */

export const listDevicesFn = createServerFn({ method: "GET" }).handler(({ context }) =>
  run(context, () => listDevices(env.DB))
)

export const createDeviceFn = createServerFn({ method: "POST" })
  .validator(z.object({ name: deviceNameSchema }))
  .handler(({ context, data }) =>
    run(context, async (by) => {
      const { device, token } = await createDevice(env.DB, data.name, by)
      return { device, config: sxcuDownload({ origin: origin(), deviceName: device.name, token }) }
    })
  )

export const renameDeviceFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: deviceIdSchema, name: deviceNameSchema }))
  .handler(({ context, data }) => run(context, () => renameDevice(env.DB, data.id, data.name)))

/** Issues a new token and returns a config that carries it. The old config stops working. */
export const rotateDeviceTokenFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: deviceIdSchema }))
  .handler(({ context, data }) =>
    run(context, async () => {
      const { device, token } = await rotateDeviceToken(env.DB, data.id)
      return { device, config: sxcuDownload({ origin: origin(), deviceName: device.name, token }) }
    })
  )

export const deleteDeviceFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: deviceIdSchema, trashFiles: z.boolean() }))
  .handler(({ context, data }) =>
    run(context, () => deleteDevice(env.DB, data.id, data.trashFiles))
  )
