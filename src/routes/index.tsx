import { createFileRoute, stripSearchParams, useNavigate } from "@tanstack/react-router"
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table"
import { cn } from "cn"
import {
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  ImagesIcon,
  MonitorSmartphoneIcon,
  MoreHorizontalIcon,
  SearchXIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import * as React from "react"
import { toast } from "sonner"
import { DataPagination } from "@/components/data-pagination"
import { DataTable } from "@/components/data-table"
import type { ColumnLayout } from "@/components/data-table"
import { DateCell } from "@/components/date-cell"
import { DeleteFilesDialog } from "@/components/delete-files-dialog"
import { FileFilters } from "@/components/file-filters"
import { FilePreviewDialog } from "@/components/file-preview-dialog"
import { FileThumb } from "@/components/file-thumb"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { listDevicesFn, listFilesFn } from "@/functions"
import { useAppInfo } from "@/hooks/use-app-info"
import { loaderTimeZone } from "@/hooks/use-time-zone"
import { KIND_LABELS, formatBytes } from "@/lib/file-kind"
import { downloadUrl, fileUrl } from "@/lib/files"
import { PER_PAGE_OPTIONS, filesSearchSchema } from "@/lib/schemas"
import type { FileItem } from "@/server/files"

const SEARCH_DEFAULTS = {
  device: "all",
  sort: "newest",
  view: "grid",
  page: 1,
  perPage: 24,
} as const

export const Route = createFileRoute("/")({
  validateSearch: filesSearchSchema,
  search: { middlewares: [stripSearchParams(SEARCH_DEFAULTS)] },
  // Switching views needs no new data.
  loaderDeps: ({ search: { view: _view, ...rest } }) => rest,
  loader: async ({ deps }) => {
    const [files, devices] = await Promise.all([
      listFilesFn({ data: { ...deps, timeZone: loaderTimeZone() } }),
      listDevicesFn(),
    ])
    return { files, devices }
  },
  component: FilesPage,
})

/** What a file's tile, row or menu can ask the page to do. */
interface FileActions {
  open: (file: FileItem) => void
  remove: (file: FileItem) => void
  isSelected: (id: string) => boolean
  toggle: (id: string, selected: boolean) => void
}
const FileActionsContext = React.createContext<FileActions | null>(null)
const useFileActions = () => React.useContext(FileActionsContext)!

async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.success("Link copied")
  } catch {
    toast.error("Could not copy the link.")
  }
}

function FileMenu({ file, className }: { file: FileItem; className?: string }) {
  const actions = useFileActions()
  const { publicOrigin } = useAppInfo()
  const url = fileUrl(publicOrigin, file)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={className}
            aria-label={`Actions for ${file.name}`}
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => void copyLink(url)}>
            <CopyIcon />
            Copy link
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href={url} target="_blank" rel="noreferrer noopener" />}>
            <ExternalLinkIcon />
            Open
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href={downloadUrl(publicOrigin, file)} />}>
            <DownloadIcon />
            Download
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem variant="destructive" onClick={() => actions.remove(file)}>
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function FileTile({ file }: { file: FileItem }) {
  const actions = useFileActions()
  const { publicOrigin } = useAppInfo()
  const selected = actions.isSelected(file.id)
  return (
    <li
      className={cn(
        "group/tile relative min-w-0 overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10 transition-shadow",
        selected && "ring-2 ring-primary"
      )}
    >
      <button
        type="button"
        className="block aspect-square w-full cursor-zoom-in focus-visible:outline-none"
        aria-label={`Preview ${file.name}`}
        onClick={() => actions.open(file)}
      >
        <FileThumb file={file} url={fileUrl(publicOrigin, file)} />
      </button>
      <div
        className={cn(
          "absolute top-2 left-2 flex rounded-md bg-background/80 p-1 backdrop-blur transition-opacity",
          "opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/tile:opacity-100 [@media(hover:hover)]:group-hover/tile:opacity-100",
          selected && "[@media(hover:hover)]:opacity-100"
        )}
      >
        <Checkbox
          checked={selected}
          onCheckedChange={(checked) => actions.toggle(file.id, checked)}
          aria-label={`Select ${file.name}`}
        />
      </div>
      <div className="flex min-w-0 items-start gap-1 p-2 pl-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={file.name}>
            {file.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {formatBytes(file.size)} · <DateCell at={file.createdAt} />
          </p>
        </div>
        <FileMenu file={file} className="-mr-1 shrink-0" />
      </div>
    </li>
  )
}

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, FileItem>()

function SelectCell({ file }: { file: FileItem }) {
  const actions = useFileActions()
  return (
    <Checkbox
      checked={actions.isSelected(file.id)}
      onCheckedChange={(checked) => actions.toggle(file.id, checked)}
      aria-label={`Select ${file.name}`}
    />
  )
}

function NameCell({ file }: { file: FileItem }) {
  const actions = useFileActions()
  const { publicOrigin } = useAppInfo()
  return (
    <button
      type="button"
      className="flex w-full min-w-0 items-center gap-3 text-left"
      onClick={() => actions.open(file)}
    >
      <span className="size-9 shrink-0 overflow-hidden rounded-md">
        <FileThumb file={file} url={fileUrl(publicOrigin, file)} iconClassName="size-4" />
      </span>
      <span
        className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
        title={file.name}
      >
        {file.name}
      </span>
    </button>
  )
}

const columns = helper.columns([
  helper.display({
    id: "select",
    header: () => <span className="sr-only">Select</span>,
    cell: (info) => <SelectCell file={info.row.original} />,
  }),
  helper.accessor("name", {
    header: "Name",
    cell: (info) => <NameCell file={info.row.original} />,
  }),
  helper.accessor("kind", {
    header: "Type",
    cell: (info) => (
      <span title={info.row.original.contentType}>{KIND_LABELS[info.getValue()]}</span>
    ),
  }),
  helper.accessor("deviceName", {
    header: "Device",
    cell: (info) =>
      info.getValue() ?? <span className="text-muted-foreground">Deleted device</span>,
  }),
  helper.accessor("size", {
    header: "Size",
    cell: (info) => formatBytes(info.getValue()),
  }),
  helper.accessor("createdAt", {
    header: "Uploaded",
    cell: (info) => <DateCell at={info.getValue()} withTime />,
  }),
  helper.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: (info) => (
      <div className="flex justify-end">
        <FileMenu file={info.row.original} />
      </div>
    ),
  }),
])

const LAYOUT: Partial<Record<string, ColumnLayout>> = {
  select: { className: "w-10", card: "hidden" },
  name: { card: "title" },
  kind: { className: "w-28 hidden lg:table-cell" },
  deviceName: { className: "w-40" },
  size: { className: "w-24 text-right" },
  createdAt: { className: "w-44" },
  actions: { className: "w-14", card: "actions" },
}

function FilesPage() {
  const { files, devices } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: "/" })

  const [picked, setSelected] = React.useState<ReadonlySet<string>>(new Set())
  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null)
  const [deleting, setDeleting] = React.useState<ReadonlyArray<FileItem> | null>(null)

  // Selection is per page: ids no longer on it (another page, deleted) do not count.
  const items = files.items
  const selected = React.useMemo(() => {
    const onPage = new Set(items.map((f) => f.id))
    return new Set([...picked].filter((id) => onPage.has(id)))
  }, [items, picked])

  const actions = React.useMemo<FileActions>(
    () => ({
      open: (file) => setPreviewIndex(items.findIndex((f) => f.id === file.id)),
      remove: (file) => setDeleting([file]),
      isSelected: (id) => selected.has(id),
      toggle: (id, on) =>
        setSelected((prev) => {
          const next = new Set(prev)
          if (on) next.add(id)
          else next.delete(id)
          return next
        }),
    }),
    [items, selected]
  )

  const table = useTable({ features, columns, data: items, getRowId: (f) => f.id })

  const allSelected = items.length > 0 && items.every((f) => selected.has(f.id))
  const someSelected = selected.size > 0 && !allSelected
  const filtered = Boolean(
    search.q || search.kinds?.length || search.from || search.to || search.device !== "all"
  )
  const first = files.total === 0 ? 0 : (files.page - 1) * search.perPage + 1
  const last = Math.min(files.total, files.page * search.perPage)

  return (
    <FileActionsContext.Provider value={actions}>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <h1 className="text-xl font-semibold tracking-tight">Files</h1>
          <p className="text-sm text-muted-foreground">
            {files.total.toLocaleString("en")} file{files.total === 1 ? "" : "s"} ·{" "}
            {formatBytes(files.totalBytes)}
            {filtered && " matching"}
          </p>
        </div>

        <FileFilters search={search} devices={devices} />

        {items.length > 0 && (
          <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/30 px-3 py-1.5 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox
                checked={allSelected}
                indeterminate={someSelected}
                onCheckedChange={(checked) =>
                  setSelected(checked ? new Set(items.map((f) => f.id)) : new Set())
                }
                aria-label="Select all files on this page"
              />
              {selected.size > 0 ? `${selected.size} selected` : "Select all"}
            </label>
            {selected.size > 0 && (
              <div className="ml-auto flex items-center gap-1">
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                  <XIcon />
                  Clear
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setDeleting(items.filter((f) => selected.has(f.id)))}
                >
                  <Trash2Icon />
                  Delete
                </Button>
              </div>
            )}
          </div>
        )}

        {items.length === 0 ? (
          <EmptyFiles filtered={filtered} hasDevices={devices.length > 0} />
        ) : search.view === "grid" ? (
          <ul
            className="grid grid-cols-[repeat(auto-fill,minmax(min(8.5rem,100%),1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] sm:gap-4"
            aria-label="Files"
          >
            {items.map((file) => (
              <FileTile key={file.id} file={file} />
            ))}
          </ul>
        ) : (
          <DataTable table={table} layout={LAYOUT} label="Files" empty={null} />
        )}

        {files.total > 0 && (
          <div className="flex flex-col items-center gap-3 md:flex-row md:justify-between">
            <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
              <span>
                {first.toLocaleString("en")}–{last.toLocaleString("en")} of{" "}
                {files.total.toLocaleString("en")}
              </span>
              <Select
                items={PER_PAGE_OPTIONS.map((n) => ({ value: n, label: `${n} per page` }))}
                value={search.perPage}
                onValueChange={(perPage) =>
                  void navigate({
                    search: (prev) => ({ ...prev, perPage: perPage ?? 24, page: 1 }),
                  })
                }
              >
                <SelectTrigger size="sm" aria-label="Files per page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PER_PAGE_OPTIONS.map((n) => (
                    <SelectItem key={n} value={n}>
                      {n} per page
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="md:ml-auto">
              <DataPagination page={files.page} pageCount={files.pageCount} />
            </div>
          </div>
        )}
      </div>

      <FilePreviewDialog
        files={items}
        index={previewIndex}
        onIndexChange={setPreviewIndex}
        onDelete={(file) => setDeleting([file])}
      />
      <DeleteFilesDialog
        files={deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onDeleted={(ids) => {
          setPreviewIndex(null)
          setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))))
        }}
      />
    </FileActionsContext.Provider>
  )
}

function EmptyFiles({ filtered, hasDevices }: { filtered: boolean; hasDevices: boolean }) {
  const navigate = useNavigate({ from: "/" })
  if (filtered) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>No files match</EmptyTitle>
          <EmptyDescription>Try a wider date range, another type, or fewer words.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            variant="outline"
            onClick={() =>
              void navigate({
                search: (prev) => ({ sort: prev.sort, view: prev.view, perPage: prev.perPage }),
              })
            }
          >
            Reset filters
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ImagesIcon />
        </EmptyMedia>
        <EmptyTitle>Nothing uploaded yet</EmptyTitle>
        <EmptyDescription>
          {hasDevices
            ? "Uploads from ShareX show up here as soon as they land."
            : "Add a device, import its config into ShareX, and uploads show up here."}
        </EmptyDescription>
      </EmptyHeader>
      {!hasDevices && (
        <EmptyContent>
          <Button onClick={() => void navigate({ to: "/devices" })}>
            <MonitorSmartphoneIcon />
            Set up a device
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}
