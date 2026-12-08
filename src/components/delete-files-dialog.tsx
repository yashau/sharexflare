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
import { deleteFilesFn } from "@/functions"
import type { FileItem } from "@/server/files"

export function DeleteFilesDialog({
  files,
  onOpenChange,
  onDeleted,
}: {
  /** null: closed. */
  files: ReadonlyArray<FileItem> | null
  onOpenChange: (open: boolean) => void
  onDeleted?: (ids: ReadonlyArray<string>) => void
}) {
  const router = useRouter()
  const [pending, setPending] = React.useState(false)
  const count = files?.length ?? 0
  const single = count === 1 ? files![0]! : null

  const confirm = async () => {
    if (!files || files.length === 0) return
    setPending(true)
    try {
      const ids = files.map((f) => f.id)
      await deleteFilesFn({ data: { ids } })
      toast.success(single ? `Deleted ${single.name}` : `Deleted ${count} files`)
      onDeleted?.(ids)
      onOpenChange(false)
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete.")
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog open={files !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">
            {single ? `Delete ${single.name}?` : `Delete ${count} files?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {single ? "Its link stops working" : "Their links stop working"} at once. This cannot be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={pending} onClick={() => void confirm()}>
            {pending && <Spinner />}
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
