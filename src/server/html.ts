/** Small standalone HTML pages the Worker answers with itself (no React, no assets). */

export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  )

/** `body` is trusted markup: escape anything interpolated into it. */
export function htmlPage(title: string, body: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 36rem; margin: 15vh auto; padding: 0 1.25rem; }
  h1 { font-size: 1.25rem; margin: 0 0 .5rem; }
  p, li { opacity: .85; overflow-wrap: anywhere; }
  p { margin: 0 0 1rem; }
  code { font-size: .9em; }
  button { font: inherit; padding: .5rem 1rem; border-radius: .5rem; border: 0; cursor: pointer;
           background: #dc2626; color: #fff; }
</style>
</head>
<body>${body}</body>
</html>`
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
