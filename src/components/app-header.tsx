import { Link } from "@tanstack/react-router"
import { ImagesIcon, MonitorSmartphoneIcon, Trash2Icon, UploadCloudIcon } from "lucide-react"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"

const NAV = [
  { to: "/", label: "Files", icon: ImagesIcon, exact: true },
  { to: "/devices", label: "Devices", icon: MonitorSmartphoneIcon, exact: false },
  { to: "/trash", label: "Trash", icon: Trash2Icon, exact: false },
] as const

export function AppHeader({ user }: { user: string }) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-[1920px] items-center gap-1 px-4 sm:gap-2 sm:px-6">
        <Link to="/" className="mr-1 flex items-center gap-2 font-semibold tracking-tight sm:mr-3">
          <UploadCloudIcon className="size-5 text-muted-foreground" />
          <span className="hidden min-[380px]:inline">sharexflare</span>
        </Link>
        <nav className="flex items-center gap-0.5">
          {NAV.map(({ to, label, icon: Icon, exact }) => (
            <Button
              key={to}
              variant="ghost"
              size="sm"
              className="px-2 text-muted-foreground data-[status=active]:text-foreground sm:px-2.5"
              nativeButton={false}
              render={<Link to={to} activeOptions={{ exact, includeSearch: false }} />}
            >
              <Icon />
              <span className="sr-only min-[420px]:not-sr-only">{label}</span>
            </Button>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <span className="hidden truncate text-sm text-muted-foreground md:inline">{user}</span>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
