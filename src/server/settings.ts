/**
 * Deployment settings. The hostnames are `vars` in wrangler.jsonc (so the
 * Deploy to Cloudflare button asks for them) and may be empty there; the rest
 * are set on the Worker in the dashboard (Settings → Variables and Secrets),
 * and `keep_vars` stops deploys from wiping them. So any of them may be
 * missing, and nothing here trusts the generated `Env` type to say otherwise.
 */
import { htmlPage } from "./html"

export const SETTING_NAMES = [
  "PUBLIC_HOST",
  "CONSOLE_HOST",
  "ACCESS_TEAM",
  "ACCESS_AUD",
  "MAX_UPLOAD_MB",
  "TRASH_DAYS",
] as const

export type SettingName = (typeof SETTING_NAMES)[number]
export type SettingsEnv = Partial<Record<SettingName, string>>

export function setting(env: SettingsEnv, name: SettingName): string {
  return (env[name] ?? "").trim()
}

/** Largest upload accepted, in MB. Default 100, the Workers request limit on Free and Pro. */
export function maxUploadMb(env: SettingsEnv): number {
  const mb = Number(setting(env, "MAX_UPLOAD_MB"))
  return Number.isFinite(mb) && mb > 0 ? mb : 100
}

/** Days a deleted file stays in the trash. Default 30. */
export function trashDays(env: SettingsEnv): number {
  const days = Number(setting(env, "TRASH_DAYS"))
  return Number.isFinite(days) && days >= 1 ? Math.floor(days) : 30
}

const TEAM_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i

/** Settings that come from wrangler.jsonc, not the dashboard. */
export const CONFIG_SETTINGS: ReadonlyArray<SettingName> = ["PUBLIC_HOST", "CONSOLE_HOST"]

/** The settings that must be set before the app can serve anyone, in setup order. */
export function missingSettings(env: SettingsEnv): Array<SettingName> {
  const missing: Array<SettingName> = []
  if (!setting(env, "PUBLIC_HOST")) missing.push("PUBLIC_HOST")
  if (!setting(env, "CONSOLE_HOST")) missing.push("CONSOLE_HOST")
  if (!TEAM_PATTERN.test(setting(env, "ACCESS_TEAM"))) missing.push("ACCESS_TEAM")
  if (!setting(env, "ACCESS_AUD")) missing.push("ACCESS_AUD")
  return missing
}

const DESCRIPTIONS: Record<SettingName, string> = {
  PUBLIC_HOST:
    "the hostname for files and ShareX uploads, e.g. <code>i.example.com</code>. Not behind Access.",
  CONSOLE_HOST:
    "the hostname of the file browser, e.g. <code>sharex.example.com</code>. Behind Access. May be the same as <code>PUBLIC_HOST</code>.",
  ACCESS_TEAM:
    "your Zero Trust team name, the <code>&lt;team&gt;</code> in <code>&lt;team&gt;.cloudflareaccess.com</code>.",
  ACCESS_AUD:
    "the <b>Application Audience (AUD) tag</b> of the Access application in front of <code>CONSOLE_HOST</code>.",
  MAX_UPLOAD_MB: "largest upload in MB (optional, default 100).",
  TRASH_DAYS: "days deleted files stay in the trash (optional, default 30).",
}

/**
 * What a fresh deploy answers until it is configured. It names only settings
 * that are missing, never a value, so it is safe to show to anyone.
 */
export function setupPage(missing: ReadonlyArray<SettingName>): Response {
  const list = (names: ReadonlyArray<SettingName>) =>
    `<ul>${names.map((name) => `<li><code>${name}</code>: ${DESCRIPTIONS[name]}</li>`).join("")}</ul>`
  const inConfig = missing.filter((name) => CONFIG_SETTINGS.includes(name))
  const inDashboard = missing.filter((name) => !CONFIG_SETTINGS.includes(name))
  const parts = ["<h1>sharexflare is deployed, but not set up yet</h1>"]
  if (inConfig.length > 0) {
    parts.push(
      `<p>In <code>wrangler.jsonc</code>, under <code>vars</code>, set the following, then commit and deploy (each deploy sets them from that file):</p>${list(inConfig)}`
    )
  }
  if (inDashboard.length > 0) {
    parts.push(
      `<p>In the Cloudflare dashboard, open this Worker's <b>Settings → Variables and Secrets</b> and add the following. They apply within seconds, and redeploys keep them.</p>${list(inDashboard)}`
    )
  }
  parts.push(`<p>Attach both hostnames under <b>Settings → Domains &amp; Routes</b>, and put
<code>CONSOLE_HOST</code> behind a Cloudflare Access application.</p>`)
  return htmlPage("sharexflare: almost there", parts.join("\n"), 503)
}
