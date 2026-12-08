import { Link as RouterLink, createFileRoute } from "@tanstack/react-router"
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table"
import {
  DownloadIcon,
  FileUpIcon,
  FolderOpenIcon,
  MonitorSmartphoneIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import * as React from "react"
import { DataTable } from "@/components/data-table"
import type { ColumnLayout } from "@/components/data-table"
import { DateCell } from "@/components/date-cell"
import { DeleteDeviceDialog } from "@/components/delete-device-dialog"
import { DeviceFormDialog } from "@/components/device-form-dialog"
import { DownloadConfigDialog } from "@/components/download-config-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"
import { listDevicesFn } from "@/functions"
import { formatBytes } from "@/lib/file-kind"
import type { Device } from "@/server/devices"

export const Route = createFileRoute("/devices")({
  loader: () => listDevicesFn(),
  head: () => ({ meta: [{ title: "Devices · sharexflare" }] }),
  component: DevicesPage,
})

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Device>()

/** Actions a row's menu can ask the page for. */
interface RowActions {
  rename: (device: Device) => void
  download: (device: Device) => void
  remove: (device: Device) => void
}
const RowActionsContext = React.createContext<RowActions | null>(null)

function ActionsCell({ device }: { device: Device }) {
  const actions = React.useContext(RowActionsContext)!
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="outline"
        size="sm"
        className="hidden lg:inline-flex"
        onClick={() => actions.download(device)}
      >
        <DownloadIcon />
        Config
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${device.name}`} />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => actions.download(device)}>
              <DownloadIcon />
              Download config
            </DropdownMenuItem>
            <DropdownMenuItem render={<RouterLink to="/" search={{ device: device.id }} />}>
              <FolderOpenIcon />
              Show its files
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => actions.rename(device)}>
              <PencilIcon />
              Rename
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onClick={() => actions.remove(device)}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

const columns = helper.columns([
  helper.accessor("name", {
    header: "Device",
    cell: (info) => (
      <RouterLink
        to="/"
        search={{ device: info.row.original.id }}
        className="block truncate font-medium underline-offset-4 hover:underline"
        title={info.getValue()}
      >
        {info.getValue()}
      </RouterLink>
    ),
  }),
  helper.accessor("tokenHint", {
    header: "Token",
    cell: (info) => (
      <span
        className="font-mono text-xs text-muted-foreground"
        title="Only the last four characters are kept"
      >
        sxf_…{info.getValue()}
      </span>
    ),
  }),
  helper.accessor("fileCount", {
    header: "Files",
    cell: (info) => info.getValue().toLocaleString("en"),
  }),
  helper.accessor("totalBytes", {
    header: "Storage",
    cell: (info) => formatBytes(info.getValue()),
  }),
  helper.accessor("lastUploadAt", {
    header: "Last upload",
    cell: (info) => <DateCell at={info.getValue()} withTime />,
  }),
  helper.accessor("createdAt", {
    header: "Added",
    cell: (info) => <DateCell at={info.getValue()} />,
  }),
  helper.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: (info) => <ActionsCell device={info.row.original} />,
  }),
])

const LAYOUT: Partial<Record<string, ColumnLayout>> = {
  name: { card: "title" },
  tokenHint: { className: "w-28" },
  fileCount: { className: "w-20 text-right" },
  totalBytes: { className: "w-24 text-right" },
  lastUploadAt: { className: "w-44" },
  createdAt: { className: "w-32" },
  actions: { className: "w-14 lg:w-32", card: "actions" },
}

function DevicesPage() {
  const devices = Route.useLoaderData()
  // undefined: closed; null: adding; a device: renaming it.
  const [editing, setEditing] = React.useState<Device | null | undefined>()
  const [downloading, setDownloading] = React.useState<Device | null>(null)
  const [removing, setRemoving] = React.useState<Device | null>(null)

  const actions = React.useMemo<RowActions>(
    () => ({ rename: setEditing, download: setDownloading, remove: setRemoving }),
    []
  )

  const table = useTable({ features, columns, data: devices, getRowId: (d) => d.id })

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">Devices</h1>
          <p className="text-sm text-muted-foreground">
            Each device is one ShareX install with its own upload token.
          </p>
        </div>
        <Button onClick={() => setEditing(null)}>
          <PlusIcon />
          Add device
        </Button>
      </div>

      <RowActionsContext.Provider value={actions}>
        <DataTable
          table={table}
          layout={LAYOUT}
          label="Devices"
          empty={
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MonitorSmartphoneIcon />
                </EmptyMedia>
                <EmptyTitle>No devices yet</EmptyTitle>
                <EmptyDescription>
                  Add one for each computer that runs ShareX, then import its config there.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={() => setEditing(null)}>
                  <PlusIcon />
                  Add device
                </Button>
              </EmptyContent>
            </Empty>
          }
        />
      </RowActionsContext.Provider>

      <SetupCard />

      <DeviceFormDialog device={editing} onOpenChange={(open) => !open && setEditing(undefined)} />
      <DownloadConfigDialog
        device={downloading}
        onOpenChange={(open) => !open && setDownloading(null)}
      />
      <DeleteDeviceDialog device={removing} onOpenChange={(open) => !open && setRemoving(null)} />
    </div>
  )
}

function SetupCard() {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileUpIcon className="size-4 text-muted-foreground" />
          Importing a config into ShareX
        </CardTitle>
        <CardDescription>The .sxcu file sets ShareX up for images, text and files.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground marker:text-foreground">
          <li>
            Copy the downloaded .sxcu file to the computer and double-click it. ShareX asks whether
            to make it the default uploader for each kind of upload; say yes.
          </li>
          <li>
            Or, in ShareX: <span className="text-foreground">Destinations</span> ›{" "}
            <span className="text-foreground">Custom uploader settings</span> ›{" "}
            <span className="text-foreground">Import</span> ›{" "}
            <span className="text-foreground">From file</span>, then pick it under Destinations for
            images, text and files.
          </li>
          <li>
            Take a screenshot (<Kbd>Ctrl</Kbd> <Kbd>Print Screen</Kbd> by default). The link is
            copied, and the file shows up under Files.
          </li>
        </ol>
      </CardContent>
    </Card>
  )
}
