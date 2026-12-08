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
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { deleteDeviceFn } from "@/functions"
import { formatBytes } from "@/lib/file-kind"
import type { Device } from "@/server/devices"

export function DeleteDeviceDialog({
  device,
  onOpenChange,
}: {
  device: Device | null
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [pending, setPending] = React.useState(false)
  // Ticked for one device only, so it starts unticked each time the dialog opens.
  const [withFilesFor, setWithFilesFor] = React.useState<string | null>(null)
  const withFiles = device !== null && withFilesFor === device.id

  const confirm = async () => {
    if (!device) return
    setPending(true)
    try {
      const { trashedFiles } = await deleteDeviceFn({
        data: { id: device.id, trashFiles: withFiles },
      })
      toast.success(
        `Deleted ${device.name}`,
        trashedFiles > 0
          ? {
              description: `${trashedFiles} file${trashedFiles === 1 ? "" : "s"} moved to the trash.`,
            }
          : undefined
      )
      onOpenChange(false)
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the device.")
    } finally {
      setPending(false)
    }
  }

  const count = device?.fileCount ?? 0

  return (
    <AlertDialog open={device !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {device?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Its upload token stops working at once. ShareX on that computer will get an error until
            it is given another device&apos;s config.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {count > 0 && (
          <Field orientation="horizontal">
            <Checkbox
              id="delete-device-files"
              checked={withFiles}
              onCheckedChange={(checked) => setWithFilesFor(checked ? (device?.id ?? null) : null)}
            />
            <FieldContent>
              <FieldLabel htmlFor="delete-device-files">
                Also move its {count} file{count === 1 ? "" : "s"} (
                {formatBytes(device?.totalBytes ?? 0)}) to the trash
              </FieldLabel>
              <FieldDescription>
                Otherwise they stay, and their links keep working.
              </FieldDescription>
            </FieldContent>
          </Field>
        )}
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
