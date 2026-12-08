import { isLocalHostname } from "./auth"
import type { SettingsEnv } from "./settings"
import { setting } from "./settings"

/**
 * Where uploaded files are served from. Deployed, that is always https on
 * PUBLIC_HOST. In local development the request's own scheme and port are kept,
 * so links work against `vp dev`.
 */
export function publicOrigin(env: SettingsEnv, requestUrl: URL): string {
  const host = setting(env, "PUBLIC_HOST")
  if (isLocalHostname(requestUrl.hostname)) {
    const port = requestUrl.port ? `:${requestUrl.port}` : ""
    return `${requestUrl.protocol}//${host}${port}`
  }
  return `https://${host}`
}

export function fileUrl(origin: string, file: { id: string; ext: string }): string {
  return `${origin}/f/${file.id}${file.ext}`
}
