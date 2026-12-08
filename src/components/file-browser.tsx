/**
 * The Files and Trash pages: one browser in two modes. Files trashes (with an
 * undo); Trash restores, deletes for good, and empties.
 */
import { Link, useRouter } from "@tanstack/react-router"
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table"
import { cn } from "cn"
import {
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  ImagesIcon,
  MonitorSmartphoneIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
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
import { FileFilters } from "@/components/file-filters"
import { FilePreviewDialog } from "@/components/file-preview-dialog"
import { FileThumb } from "@/components/file-thumb"
import type { PurgeTarget } from "@/components/purge-files-dialog"
import { PurgeFilesDialog } from "@/components/purge-files-dialog"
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
import { restoreFilesFn, trashFilesFn } from "@/functions"
import { useAppInfo } from "@/hooks/use-app-info"
import { useSetFilesSearch } from "@/hooks/use-files-search"
import { KIND_LABELS, formatBytes } from "@/lib/file-kind"
import { daysLeft, downloadUrl, fileUrl, previewUrl } from "@/lib/files"
import type { FilesSearch } from "@/lib/schemas"
import { PER_PAGE_OPTIONS } from "@/lib/schemas"
import type { Device } from "@/server/devices"
import type { FileItem, FilePage } from "@/server/files"

export type BrowserMode = "files" | "trash"

/** What a file's tile, row or menu can ask the page to do. */
interface FileActions {
  mode: BrowserMode
  open: (file: FileItem) => void
  trash: (files: ReadonlyArray<FileItem>) => void
  restore: (files: ReadonlyArray<FileItem>) => void
  purge: (files: ReadonlyArray<FileItem>) => void
  isSelected: (id: string) => boolean
  toggle: (id: string, selected: boolean) => void
}
const FileActionsContext = React.createContext<FileActions | null>(null)
const useFileActions = () => React.useContext(FileActionsContext)!

const plural = (n: number) => `${n.toLocaleString("en")} file${n === 1 ? "" : "s"}`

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
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          {actions.mode === "files" ? (
            <>
              <DropdownMenuItem onClick={() => void copyLink(url)}>
                <CopyIcon />
                Copy link
              </DropdownMenuItem>
              <DropdownMenuItem render={<a href={url} target="_blank" rel="noreferrer noopener" />}>
                <ExternalLinkIcon />
                Open
              </DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem onClick={() => actions.restore([file])}>
              <RotateCcwIcon />
              Restore
            </DropdownMenuItem>
          )}
          <DropdownMenuItem render={<a href={downloadUrl(file)} />}>
            <DownloadIcon />
            Download
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {actions.mode === "files" ? (
            <DropdownMenuItem variant="destructive" onClick={() => actions.trash([file])}>
              <Trash2Icon />
              Move to trash
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem variant="destructive" onClick={() => actions.purge([file])}>
              <Trash2Icon />
              Delete for good
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Under a file's name: its size and upload date, or in the trash, how long it has left. */
function FileMeta({ file }: { file: FileItem }) {
  const { trashDays } = useAppInfo()
  if (file.deletedAt !== null) {
    const left = daysLeft(file.deletedAt, trashDays)
    return (
      <>
        {formatBytes(file.size)} · {left === 0 ? "goes today" : `${left}d left`}
      </>
    )
  }
  return (
    <>
      {formatBytes(file.size)} · <DateCell at={file.createdAt} />
    </>
  )
}

function FileTile({ file }: { file: FileItem }) {
  const actions = useFileActions()
  const selected = actions.isSelected(file.id)
  return (
    <li
      className={cn(
        "group/tile relative min-w-0 overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10",
        selected && "ring-2 ring-primary"
      )}
    >
      <button
        type="button"
        className="block aspect-square w-full cursor-zoom-in focus-visible:outline-none"
        aria-label={`Preview ${file.name}`}
        onClick={() => actions.open(file)}
      >
        <FileThumb file={file} url={previewUrl(file)} />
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
            <FileMeta file={file} />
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
  return (
    <button
      type="button"
      className="flex w-full min-w-0 items-center gap-3 text-left"
      onClick={() => actions.open(file)}
    >
      <span className="size-9 shrink-0 overflow-hidden rounded-md">
        <FileThumb file={file} url={previewUrl(file)} iconClassName="size-4" />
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

function TrashLeftCell({ file }: { file: FileItem }) {
  const { trashDays } = useAppInfo()
  if (file.deletedAt === null) return null
  const left = daysLeft(file.deletedAt, trashDays)
  return <span>{left === 0 ? "Today" : `${left} day${left === 1 ? "" : "s"}`}</span>
}

function columnsFor(mode: BrowserMode) {
  return helper.columns([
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
    mode === "trash"
      ? helper.accessor("deletedAt", {
          header: "Gone in",
          cell: (info) => <TrashLeftCell file={info.row.original} />,
        })
      : helper.accessor("createdAt", {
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
}

const COLUMNS = { files: columnsFor("files"), trash: columnsFor("trash") }

const LAYOUT: Partial<Record<string, ColumnLayout>> = {
  select: { className: "w-10", card: "hidden" },
  name: { card: "title" },
  kind: { className: "w-28 hidden lg:table-cell" },
  deviceName: { className: "w-40" },
  size: { className: "w-24 text-right" },
  createdAt: { className: "w-44" },
  deletedAt: { className: "w-28" },
  actions: { className: "w-14", card: "actions" },
}

export function FileBrowser({
  mode,
  files,
  devices,
  search,
}: {
  mode: BrowserMode
  files: FilePage
  devices: ReadonlyArray<Device>
  search: FilesSearch
}) {
  const router = useRouter()
  const setSearch = useSetFilesSearch()
  const { trashDays } = useAppInfo()

  const [picked, setPicked] = React.useState<ReadonlySet<string>>(new Set())
  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null)
  const [purging, setPurging] = React.useState<PurgeTarget | null>(null)

  // Selection is per page: ids no longer on it (another page, moved) do not count.
  const items = files.items
  const selected = React.useMemo(() => {
    const onPage = new Set(items.map((f) => f.id))
    return new Set([...picked].filter((id) => onPage.has(id)))
  }, [items, picked])

  const restore = React.useCallback(
    async (list: ReadonlyArray<FileItem>, quiet = false) => {
      try {
        const restored = await restoreFilesFn({ data: { ids: list.map((f) => f.id) } })
        if (!quiet) toast.success(`Restored ${plural(restored)}`)
        await router.invalidate()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not restore.")
      }
    },
    [router]
  )

  const trash = React.useCallback(
    async (list: ReadonlyArray<FileItem>) => {
      try {
        const moved = await trashFilesFn({ data: { ids: list.map((f) => f.id) } })
        setPreviewIndex(null)
        toast.success(
          list.length === 1
            ? `Moved ${list[0]!.name} to the trash`
            : `Moved ${plural(moved)} to the trash`,
          {
            description: `Deleted for good after ${trashDays} days.`,
            action: { label: "Undo", onClick: () => void restore(list, true) },
          }
        )
        await router.invalidate()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not move to the trash.")
      }
    },
    [router, restore, trashDays]
  )

  const actions = React.useMemo<FileActions>(
    () => ({
      mode,
      open: (file) => setPreviewIndex(items.findIndex((f) => f.id === file.id)),
      trash: (list) => void trash(list),
      restore: (list) => {
        setPreviewIndex(null)
        void restore(list)
      },
      purge: (list) => setPurging({ files: list }),
      isSelected: (id) => selected.has(id),
      toggle: (id, on) =>
        setPicked((prev) => {
          const next = new Set(prev)
          if (on) next.add(id)
          else next.delete(id)
          return next
        }),
    }),
    [mode, items, selected, trash, restore]
  )

  const table = useTable({
    features,
    columns: COLUMNS[mode],
    data: items,
    getRowId: (f) => f.id,
  })

  const selectedFiles = items.filter((f) => selected.has(f.id))
  const allSelected = items.length > 0 && selectedFiles.length === items.length
  const filtered = Boolean(
    search.q || search.kinds?.length || search.from || search.to || search.device !== "all"
  )
  const first = files.total === 0 ? 0 : (files.page - 1) * search.perPage + 1
  const last = Math.min(files.total, files.page * search.perPage)

  return (
    <FileActionsContext.Provider value={actions}>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">
              {mode === "files" ? "Files" : "Trash"}
            </h1>
            {mode === "trash" && (
              <p className="text-sm text-muted-foreground">
                Files here no longer load. Each is deleted for good {trashDays} days after it was
                trashed.
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted-foreground">
              {plural(files.total)} · {formatBytes(files.totalBytes)}
              {filtered && " matching"}
            </p>
            {mode === "trash" && files.total > 0 && !filtered && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setPurging({ all: files.total })}
              >
                <Trash2Icon />
                Empty trash
              </Button>
            )}
          </div>
        </div>

        <FileFilters search={search} devices={devices} />

        {items.length > 0 && (
          <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/30 px-3 py-1.5 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox
                checked={allSelected}
                indeterminate={selected.size > 0 && !allSelected}
                onCheckedChange={(checked) =>
                  setPicked(checked ? new Set(items.map((f) => f.id)) : new Set())
                }
                aria-label="Select all files on this page"
              />
              {selected.size > 0 ? `${selected.size} selected` : "Select all"}
            </label>
            {selected.size > 0 && (
              <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
                <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
                  <XIcon />
                  Clear
                </Button>
                {mode === "files" ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => actions.trash(selectedFiles)}
                  >
                    <Trash2Icon />
                    Move to trash
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => actions.restore(selectedFiles)}
                    >
                      <RotateCcwIcon />
                      Restore
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => actions.purge(selectedFiles)}
                    >
                      <Trash2Icon />
                      Delete for good
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {items.length === 0 ? (
          <EmptyState mode={mode} filtered={filtered} hasDevices={devices.length > 0} />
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
                  setSearch((prev) => ({ ...prev, perPage: perPage ?? 24, page: 1 }))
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
        onTrash={(file) => actions.trash([file])}
        onRestore={(file) => actions.restore([file])}
        onPurge={(file) => actions.purge([file])}
      />
      <PurgeFilesDialog
        target={purging}
        onOpenChange={(open) => !open && setPurging(null)}
        onPurged={() => {
          setPreviewIndex(null)
          setPicked(new Set())
        }}
      />
    </FileActionsContext.Provider>
  )
}

function EmptyState({
  mode,
  filtered,
  hasDevices,
}: {
  mode: BrowserMode
  filtered: boolean
  hasDevices: boolean
}) {
  const setSearch = useSetFilesSearch()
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
              setSearch((prev) => ({ sort: prev.sort, view: prev.view, perPage: prev.perPage }))
            }
          >
            Reset filters
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  if (mode === "trash") {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Trash2Icon />
          </EmptyMedia>
          <EmptyTitle>The trash is empty</EmptyTitle>
          <EmptyDescription>
            Files you delete wait here before they are gone for good.
          </EmptyDescription>
        </EmptyHeader>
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
          <Button nativeButton={false} render={<Link to="/devices" />}>
            <MonitorSmartphoneIcon />
            Set up a device
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}
