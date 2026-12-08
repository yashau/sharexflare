import { isLocalHostname } from "./auth"

/**
 * Where uploaded files are served from. Deployed, that is always https on
 * PUBLIC_HOST. In local development the request's own scheme and port are kept,
 * so links work against `vp dev`.
 */
export function publicOrigin(env: { PUBLIC_HOST: string }, requestUrl: URL): string {
  if (isLocalHostname(requestUrl.hostname)) {
    const port = requestUrl.port ? `:${requestUrl.port}` : ""
    return `${requestUrl.protocol}//${env.PUBLIC_HOST}${port}`
  }
  return `https://${env.PUBLIC_HOST}`
}

export function fileUrl(origin: string, file: { id: string; ext: string }): string {
  return `${origin}/f/${file.id}${file.ext}`
}
