<div align="center">

# sharexflare

### A ShareX custom uploader on Cloudflare: uploads to R2, a file browser behind Access, nothing else to run.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yashau/sharexflare)

[![CI](https://github.com/yashau/sharexflare/actions/workflows/ci.yml/badge.svg)](https://github.com/yashau/sharexflare/actions/workflows/ci.yml)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)
![Access](https://img.shields.io/badge/auth-Cloudflare%20Access-F38020?logo=cloudflare&logoColor=white)
![TanStack Start](https://img.shields.io/badge/TanStack-Start%20%C2%B7%20Router%20%C2%B7%20Table-FF4154?logo=reactquery&logoColor=white)
![Vite+](https://img.shields.io/badge/Vite%2B-vp-646CFF?logo=vite&logoColor=white)
![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)

**[Features](#-features)** · **[How it works](#-how-it-works)** · **[Deploy](#-deploy)** ·
**[ShareX](#-set-up-sharex)** · **[Security](#-security-model)** · **[Develop](#-develop)**

<br>

<img src=".github/assets/screenshots/files-light.png" alt="The Files page: a grid of uploaded screenshots with search, type, device, date and sort filters above" width="900">

</div>

---

## ✨ Features

|                              |                                                                                                                                                                               |
| :--------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 📤 **ShareX uploads**        | Images, text and files, through one custom uploader. ShareX gets back the link, a thumbnail link and a deletion link.                                                         |
| 💻 **Devices**               | One per ShareX install, each with its own upload token. Add, rename, delete, and download a ready-to-import `.sxcu` config for any of them.                                   |
| 🖼️ **Gallery and list**      | Thumbnails (images and video first frames) or a table. A large preview with arrow-key navigation, and inline text, video and audio.                                           |
| 🔎 **Filters**               | Search by name, file type, device, upload date (a two-month range picker with presets, like a booking site) and sort order. Filters and page live in the URL.                 |
| 📄 **Pagination**            | Numbered pages, 24, 48 or 96 per page.                                                                                                                                        |
| 🗑️ **Trash**                 | Delete one file or a selection; it goes to the trash, with an undo. Restore or delete for good from there. Anything left in the trash is purged after 30 days (configurable). |
| 🌗 **Light, dark, system**   | System is the default. An explicit choice is never overridden by the OS.                                                                                                      |
| 📱 **No sideways scrolling** | Checked at every width from 320 px phones to 3840 px (2160p) screens. Tables become cards on phones.                                                                          |
| 🔐 **Cloudflare Access**     | The console sits behind Access, and the Worker verifies Access's signed JWT itself on every request.                                                                          |

<table>
  <tr>
    <td width="66%"><img src=".github/assets/screenshots/preview-dark.png" alt="A large preview of an upload in dark mode, with its link, Open, Save and Trash"></td>
    <td width="34%"><img src=".github/assets/screenshots/mobile-dark.png" alt="The Files page on a phone in dark mode, two tiles per row"></td>
  </tr>
  <tr>
    <td width="66%"><img src=".github/assets/screenshots/filters-light.png" alt="The upload-date filter: presets beside a two-month calendar"></td>
    <td width="34%"><img src=".github/assets/screenshots/mobile-devices-light.png" alt="The Devices page on a phone, each device as a card"></td>
  </tr>
  <tr>
    <td colspan="2"><img src=".github/assets/screenshots/devices-dark.png" alt="The Devices page in dark mode: name, token hint, file count, storage, last upload, and a Config button per device"></td>
  </tr>
</table>

## 🧭 How it works

```mermaid
flowchart LR
    sharex([ShareX]) -->|"POST /api/upload<br/>Bearer device token"| P
    viewers([Anyone with a link]) -->|GET /f/id.png| P
    you([You]) -->|SSO| A[Cloudflare Access<br/>CONSOLE_HOST only]
    A -->|signed JWT| C

    subgraph W [One Worker]
      direction TB
      P[PUBLIC_HOST<br/>upload, files, deletion links]
      C[CONSOLE_HOST<br/>verifies the JWT itself]
      C --> UI[File browser + devices<br/>TanStack Start]
    end

    P --> R2[(R2<br/>file bytes)]
    P --> D1[(D1<br/>devices, file metadata)]
    UI --> R2
    UI --> D1
    cron[[Daily cron]] -->|purge old trash| W
```

- **One script, two hostnames** (which may also be one and the same). `PUBLIC_HOST` serves files,
  the upload endpoint and deletion links, and must stay public. `CONSOLE_HOST` serves the file
  browser and sits behind Access.
- **Tokens are never stored.** A device's upload token exists only in its `.sxcu` file; the
  database keeps a SHA-256 of it. Downloading a device's config again issues a new token, and the
  old config stops working.
- **Uploaded files are untrusted.** They are served with a sandboxing Content-Security-Policy and
  `nosniff`, so an uploaded HTML or SVG file cannot run script as the site.

## 🚀 Deploy

### With the button

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yashau/sharexflare)

The button copies this repository to your GitHub account, creates the D1 database and R2 bucket,
applies the database migrations and deploys the Worker. It asks for the variables below; you can
change them later under the Worker's **Settings → Variables and Secrets**. Then do steps 2–4 of
the manual setup: attach the hostnames, set up Access, and fill in `ACCESS_TEAM` and `ACCESS_AUD`.

Until `ACCESS_TEAM` and `ACCESS_AUD` are set, the console refuses every request. That is on
purpose.

| Variable        | What it is                                                                                       |
| :-------------- | :----------------------------------------------------------------------------------------------- |
| `PUBLIC_HOST`   | Hostname for files and uploads, e.g. `i.example.com`. Not behind Access.                         |
| `CONSOLE_HOST`  | Hostname of the file browser, e.g. `sharex.example.com`. Behind Access. May equal `PUBLIC_HOST`. |
| `ACCESS_TEAM`   | Your Zero Trust team name, the `<team>` in `<team>.cloudflareaccess.com`.                        |
| `ACCESS_AUD`    | The Access application's **Audience (AUD) tag**.                                                 |
| `MAX_UPLOAD_MB` | Largest upload, in MB (default 100, the Workers request limit on Free and Pro).                  |
| `TRASH_DAYS`    | Days a deleted file stays in the trash (default 30).                                             |

### By hand

<details>
<summary><b>1. Deploy the Worker</b></summary>

You need [mise](https://mise.jdx.dev); everything else is pinned in the repository.

```bash
mise install          # Node, pnpm and Vite+, at the versions in mise.toml
pnpm install
pnpm exec wrangler login
```

Set `PUBLIC_HOST` and `CONSOLE_HOST` in `wrangler.jsonc`, and uncomment `routes` with the same
two hostnames (both must be in a zone on your account). Then:

```bash
pnpm run deploy       # applies D1 migrations, then deploys
```

The first deploy creates the `sharexflare` D1 database and R2 bucket.

</details>

<details>
<summary><b>2. Attach the hostnames</b></summary>

If you did not use `routes`: **Workers & Pages → sharexflare → Settings → Domains & Routes → Add
→ Custom domain**, once for `PUBLIC_HOST` and once for `CONSOLE_HOST`. Requests to any other
hostname, `workers.dev` included, get a 404.

</details>

<details>
<summary><b>3. Put the console behind Cloudflare Access</b></summary>

**Zero Trust → Access controls → Applications → Add an application → Self-hosted**, with
`CONSOLE_HOST` as the domain and an empty path, and a policy that allows you (your email, your
domain, or a group). **Never put `PUBLIC_HOST` behind Access**: ShareX could no longer upload, and
links would stop working for everyone else.

If both are **the same hostname**, add a second self-hosted application on that hostname for each
of the paths `api/upload`, `f/` and `d/`, each with one policy whose action is **Bypass** and
which includes **Everyone**. Access applies the most specific path, so these three stay public and
everything else asks you to sign in.

Copy the application's **Audience (AUD) tag** and your **team name** into `ACCESS_AUD` and
`ACCESS_TEAM` (in `wrangler.jsonc` and redeploy, or in the dashboard). Neither is a secret.

</details>

<details>
<summary><b>4. Check it</b></summary>

```bash
curl -i https://sharex.example.com/          # stopped by Access (a redirect to sign in)
curl -i -X POST https://i.example.com/api/upload
                                             # 401 {"error":"Missing or unknown upload token…"}
```

Open `CONSOLE_HOST`, sign in, and add a device.

</details>

## 📤 Set up ShareX

1. In the console, **Devices → Add device**. Its `.sxcu` config downloads straight away.
2. On that computer, double-click the `.sxcu` file. ShareX asks whether to make it the uploader for
   images, text and files: say yes. (Or **Destinations → Custom uploader settings → Import → From
   file**, then choose it under Destinations.)
3. Take a screenshot. The link is copied to the clipboard, and the file shows up under Files.

Lost the file, or worried the token leaked? **Download config** again: the new file carries a new
token, and the old one stops working at once.

## 🔒 Security model

- **The console trusts nothing it has not checked.** Every request to `CONSOLE_HOST` must carry an
  Access JWT that the Worker verifies (RS256 only, against your team's keys, issuer and AUD).
  Without `ACCESS_TEAM` and `ACCESS_AUD` it refuses everything. Access service tokens are refused:
  the console is for people.
- **Cross-site requests are refused** by the Worker itself (`Origin`, `Sec-Fetch-Site`, and a custom
  header on every server function call), whatever the framework also does.
- **Upload tokens and deletion secrets are stored only as SHA-256 hashes.**
- **File ids are random** (8 characters from a 57-letter alphabet, about 46 bits), so links can't be
  enumerated. Anyone with a link can see that file, as with any image host.
- **Uploads can't attack the site.** Files are served with `Content-Security-Policy: sandbox`, which
  puts them in an opaque origin with no script, plus `X-Content-Type-Options: nosniff`.
- **Deletion links only ask on GET.** Deleting takes a POST from the page, so link previewers can't
  delete anything; and a deleted file goes to the trash, not straight to oblivion.

## 🛠️ Develop

```bash
mise install && pnpm install
cp .dev.vars.sample .dev.vars
pnpm db:migrate:local
pnpm dev
```

| URL                            | What it is                                                           |
| :----------------------------- | :------------------------------------------------------------------- |
| http://localhost:3000          | The console. `DEV_ACCESS_EMAIL` in `.dev.vars` stands in for Access. |
| http://i.localhost:3000/f/<id> | Files and the upload endpoint. Browsers resolve `*.localhost` here.  |

The stand-in for Access works only on `localhost` and `*.localhost`, so it can never authenticate a
deployed request.

| Command           | What it does                                                           |
| :---------------- | :--------------------------------------------------------------------- |
| `vp check`        | Format (Oxfmt), lint (Oxlint, type-aware) and type-check               |
| `vp test`         | Tests, against real D1 and R2 from Miniflare                           |
| `vp build`        | Production build                                                       |
| `pnpm cf-typegen` | Regenerate `worker-configuration.d.ts` after changing `wrangler.jsonc` |

### Stack

| Layer   | Choice                                                                                     |
| :------ | :----------------------------------------------------------------------------------------- |
| Runtime | Cloudflare Workers, D1, R2, a daily cron trigger                                           |
| Auth    | Cloudflare Access for people (JWT verified with `jose`); bearer tokens for ShareX          |
| App     | TanStack Start + Router, TanStack Table v9, React 19, Zod 4                                |
| UI      | shadcn (`base-nova`: Base UI) registry components, unmodified; Tailwind CSS 4              |
| Tooling | mise (Node 26, pnpm 12), Vite+ (`vp`: Vite, Vitest, Oxlint, Oxfmt), TypeScript 7, Wrangler |

## License

[MIT](LICENSE)
