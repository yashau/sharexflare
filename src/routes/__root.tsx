import { HeadContent, Outlet, Scripts, createRootRoute, useRouter } from "@tanstack/react-router"
import * as React from "react"
import { AppHeader } from "@/components/app-header"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { TZ_COOKIE, getAppInfo } from "@/functions"
import { browserTimeZone } from "@/hooks/use-time-zone"
import { ThemeProvider, themeScript, useTheme } from "@/lib/theme"
import appCss from "../styles.css?url"

export const Route = createRootRoute({
  loader: () => getAppInfo(),
  // These facts change only on redeploy.
  staleTime: Infinity,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "robots", content: "noindex" },
      { title: "sharexflare" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
    scripts: [{ children: themeScript }],
  }),
  notFoundComponent: () => (
    <div className="py-16 text-center">
      <h1 className="text-lg font-medium">Page not found</h1>
      <p className="text-sm text-muted-foreground">There is nothing at this address.</p>
    </div>
  ),
  shellComponent: RootDocument,
  component: RootLayout,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    // The head script sets the theme class before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <TooltipProvider>
            {children}
            <ThemedToaster />
          </TooltipProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}

/** The registry Toaster reads next-themes; hand it this app's resolved theme instead. */
function ThemedToaster() {
  const { resolved } = useTheme()
  return <Toaster theme={resolved} position="bottom-right" />
}

/**
 * Dates on screen always follow the browser (see useTimeZone). When the
 * server's guess for the first page was wrong, remember the browser's zone so
 * the next first page is right, and reload this page's data: date filters were
 * cut at the guessed zone's midnight.
 */
function useViewerTimeZone(serverZone: string) {
  const router = useRouter()
  React.useEffect(() => {
    const zone = browserTimeZone()
    if (zone === serverZone) return
    const secure = location.protocol === "https:" ? "; Secure" : ""
    document.cookie = `${TZ_COOKIE}=${encodeURIComponent(zone)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
    void router.invalidate()
  }, [router, serverZone])
}

function RootLayout() {
  const info = Route.useLoaderData()
  useViewerTimeZone(info.timeZone)
  return (
    <div className="min-h-svh">
      <AppHeader user={info.user} />
      <main className="mx-auto w-full max-w-[1920px] px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  )
}
