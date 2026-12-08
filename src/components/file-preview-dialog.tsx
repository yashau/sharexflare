import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  ExternalLinkIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react"
import * as React from "react"
import { CopyButton } from "@/components/copy-button"
import { DateCell } from "@/components/date-cell"
import { KIND_ICONS } from "@/components/file-thumb"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { useAppInfo } from "@/hooks/use-app-info"
import { formatBytes, isPreviewableImage } from "@/lib/file-kind"
import { daysLeft, downloadUrl, fileUrl, previewUrl } from "@/lib/files"
import type { FileItem } from "@/server/files"

const TEXT_PREVIEW_BYTES = 64 * 1024

/** The start of a text file, fetched from the console's own preview route. */
function TextPreview({ url, size }: { url: string; size: number }) {
  const [text, setText] = React.useState<string | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    const controller = new AbortController()
    fetch(url, {
      headers: { Range: `bytes=0-${TEXT_PREVIEW_BYTES - 1}` },
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error())))
      .then(setText, () => !controller.signal.aborted && setFailed(true))
    return () => controller.abort()
  }, [url])

  if (failed) return <p className="text-sm text-muted-foreground">Could not load the text.</p>
  if (text === null) return <Spinner />
  return (
    <pre className="size-full overflow-auto p-4 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
      {text}
      {size > TEXT_PREVIEW_BYTES && (
        <span className="mt-2 block text-muted-foreground">
          … the first {formatBytes(TEXT_PREVIEW_BYTES)} of {formatBytes(size)}
        </span>
      )}
    </pre>
  )
}

function Preview({ file, url }: { file: FileItem; url: string }) {
  if (file.kind === "image" && isPreviewableImage(file.contentType)) {
    return <img src={url} alt={file.name} className="max-h-full max-w-full object-contain" />
  }
  if (file.kind === "video") {
    return (
      <video
        key={url}
        src={url}
        controls
        playsInline
        className="max-h-full max-w-full"
        aria-label={file.name}
      />
    )
  }
  if (file.kind === "audio") {
    return <audio key={url} src={url} controls className="w-full max-w-md" aria-label={file.name} />
  }
  if (file.kind === "text") return <TextPreview key={url} url={url} size={file.size} />
  const Icon = KIND_ICONS[file.kind]
  return (
    <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
      <Icon className="size-12" aria-hidden />
      No preview for {file.contentType}
    </div>
  )
}

/**
 * One file, large, with its details and actions. Arrow keys (and the buttons)
 * move through the files on the current page.
 */
export function FilePreviewDialog({
  files,
  index,
  onIndexChange,
  onTrash,
  onRestore,
  onPurge,
}: {
  files: ReadonlyArray<FileItem>
  /** null: closed. */
  index: number | null
  onIndexChange: (index: number | null) => void
  onTrash: (file: FileItem) => void
  onRestore: (file: FileItem) => void
  onPurge: (file: FileItem) => void
}) {
  const { publicOrigin, trashDays } = useAppInfo()
  const file = index === null ? undefined : files[index]
  const hasPrev = index !== null && index > 0
  const hasNext = index !== null && index < files.length - 1

  const go = React.useCallback(
    (delta: number) => {
      if (index === null) return
      const next = index + delta
      if (next >= 0 && next < files.length) onIndexChange(next)
    },
    [index, files.length, onIndexChange]
  )

  React.useEffect(() => {
    if (index === null) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, video, audio")) return
      if (event.key === "ArrowLeft") go(-1)
      if (event.key === "ArrowRight") go(1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [index, go])

  const url = file ? fileUrl(publicOrigin, file) : ""
  const trashed = file?.deletedAt != null

  return (
    <Dialog open={file !== undefined} onOpenChange={(open) => !open && onIndexChange(null)}>
      <DialogContent className="grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl">
        {file && (
          <>
            <DialogHeader className="min-w-0 pr-8">
              <DialogTitle className="truncate" title={file.name}>
                {file.name}
              </DialogTitle>
              <DialogDescription className="flex flex-wrap gap-x-3 gap-y-0.5">
                <span>{formatBytes(file.size)}</span>
                <span>{file.contentType}</span>
                <DateCell at={file.createdAt} withTime />
                <span>{file.deviceName ?? "Deleted device"}</span>
              </DialogDescription>
            </DialogHeader>

            <div className="relative flex h-[min(60svh,40rem)] min-h-40 min-w-0 items-center justify-center overflow-hidden rounded-lg bg-muted/50">
              <Preview file={file} url={previewUrl(file)} />
              {hasPrev && (
                <Button
                  variant="secondary"
                  size="icon"
                  className="absolute top-1/2 left-2 -translate-y-1/2 opacity-80 hover:opacity-100"
                  aria-label="Previous file"
                  onClick={() => go(-1)}
                >
                  <ChevronLeftIcon />
                </Button>
              )}
              {hasNext && (
                <Button
                  variant="secondary"
                  size="icon"
                  className="absolute top-1/2 right-2 -translate-y-1/2 opacity-80 hover:opacity-100"
                  aria-label="Next file"
                  onClick={() => go(1)}
                >
                  <ChevronRightIcon />
                </Button>
              )}
            </div>

            <DialogFooter className="min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {trashed ? (
                <p className="text-sm text-muted-foreground">
                  In the trash: deleted for good in {daysLeft(file.deletedAt!, trashDays)} day
                  {daysLeft(file.deletedAt!, trashDays) === 1 ? "" : "s"}.
                </p>
              ) : (
                <InputGroup className="min-w-0 sm:max-w-md">
                  <InputGroupInput
                    readOnly
                    value={url}
                    aria-label="Link"
                    className="font-mono text-xs"
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <InputGroupAddon align="inline-end">
                    <CopyButton value={url} label="Copy link" size="icon-xs" />
                  </InputGroupAddon>
                </InputGroup>
              )}
              <div className="grid grid-cols-3 gap-2 sm:flex">
                {trashed ? (
                  <Button variant="outline" onClick={() => onRestore(file)}>
                    <RotateCcwIcon />
                    Restore
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    nativeButton={false}
                    render={<a href={url} target="_blank" rel="noreferrer noopener" />}
                  >
                    <ExternalLinkIcon />
                    Open
                  </Button>
                )}
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<a href={downloadUrl(file)} />}
                >
                  <DownloadIcon />
                  Save
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => (trashed ? onPurge(file) : onTrash(file))}
                >
                  <Trash2Icon />
                  {trashed ? "Delete" : "Trash"}
                </Button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
