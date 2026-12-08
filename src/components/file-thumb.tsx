import {
  FileArchiveIcon,
  FileAudioIcon,
  FileCodeIcon,
  FileIcon,
  FileTextIcon,
  FileVideoIcon,
  ImageIcon,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "cn"
import * as React from "react"
import type { FileKind } from "@/lib/file-kind"
import { isPreviewableImage } from "@/lib/file-kind"
import type { FileItem } from "@/server/files"

export const KIND_ICONS: Record<FileKind, LucideIcon> = {
  image: ImageIcon,
  video: FileVideoIcon,
  audio: FileAudioIcon,
  text: FileCodeIcon,
  document: FileTextIcon,
  archive: FileArchiveIcon,
  other: FileIcon,
}

/**
 * A square-ish preview of a file: the image itself, a video's first frame, or
 * the icon for its kind. Fills its parent, which sets the size.
 */
export function FileThumb({
  file,
  url,
  className,
  iconClassName,
}: {
  file: FileItem
  url: string
  className?: string
  iconClassName?: string
}) {
  const [failed, setFailed] = React.useState(false)
  const Icon = KIND_ICONS[file.kind]

  let content: React.ReactNode
  if (!failed && file.kind === "image" && isPreviewableImage(file.contentType)) {
    content = (
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className="size-full object-cover"
      />
    )
  } else if (!failed && file.kind === "video") {
    content = (
      <video
        // The fragment asks for a frame just past the start, which is rarely black.
        src={`${url}#t=0.1`}
        preload="metadata"
        muted
        playsInline
        tabIndex={-1}
        onError={() => setFailed(true)}
        className="pointer-events-none size-full object-cover"
      />
    )
  } else {
    content = <Icon className={cn("size-8 text-muted-foreground", iconClassName)} aria-hidden />
  }

  return (
    <div
      className={cn(
        "flex size-full items-center justify-center overflow-hidden bg-muted",
        className
      )}
    >
      {content}
    </div>
  )
}
