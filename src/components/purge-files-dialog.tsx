import { useRouter } from "@tanstack/react-router"
import * as React from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { emptyTrashFn, purgeFilesFn } from "@/functions"
import type { FileItem } from "@/server/files"

/** What to delete for good: some trashed files, or the whole trash. */
export type PurgeTarget = { files: ReadonlyArray<FileItem> } | { all: number }

const plural = (n: number) => `${n.toLocaleString("en")} file${n === 1 ? "" : "s"}`

export function PurgeFilesDialog({
  target,
  onOpenChange,
  onPurged,
}: {
  /** null: closed. */
  target: PurgeTarget | null
  onOpenChange: (open: boolean) => void
  onPurged?: () => void
}) {
  const router = useRouter()
  const [pending, setPending] = React.useState(false)

  const single = target && "files" in target && target.files.length === 1 ? target.files[0]! : null
  const count = !target ? 0 : "files" in target ? target.files.length : target.all
  const title = !target
    ? ""
    : "all" in target
      ? "Empty the trash?"
      : single
        ? `Delete ${single.name} for good?`
        : `Delete ${plural(count)} for good?`

  const confirm = async () => {
    if (!target) return
    setPending(true)
    try {
      const purged =
        "all" in target
          ? await emptyTrashFn()
          : await purgeFilesFn({ data: { ids: target.files.map((f) => f.id) } })
      toast.success(`Deleted ${plural(purged)} for good`)
      onPurged?.()
      onOpenChange(false)
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete.")
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog open={target !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">{title}</AlertDialogTitle>
          <AlertDialogDescription>
            {target && "all" in target
              ? `All ${plural(count)} in the trash are deleted for good.`
              : "The files are removed from storage."}{" "}
            This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={pending} onClick={() => void confirm()}>
            {pending && <Spinner />}
            {target && "all" in target ? "Empty trash" : "Delete for good"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
