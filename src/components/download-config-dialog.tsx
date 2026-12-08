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
import { rotateDeviceTokenFn } from "@/functions"
import { downloadText } from "@/lib/download"
import type { Device } from "@/server/devices"

/**
 * Tokens are stored only as hashes, so a config cannot be downloaded twice:
 * each download carries a new token, and the previous config stops working.
 */
export function DownloadConfigDialog({
  device,
  onOpenChange,
}: {
  device: Device | null
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [pending, setPending] = React.useState(false)

  const confirm = async () => {
    if (!device) return
    setPending(true)
    try {
      const { config } = await rotateDeviceTokenFn({ data: { id: device.id } })
      downloadText(config.fileName, config.contents)
      toast.success(`New config for ${device.name}`, {
        description: `Open ${config.fileName} on that computer to import it into ShareX.`,
      })
      onOpenChange(false)
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not issue a new config.")
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog open={device !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Download a new config for {device?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            The config carries a new upload token. The one ShareX has now stops working at once, so
            import the new file on that computer. Uploaded files are not affected.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button disabled={pending} onClick={() => void confirm()}>
            {pending && <Spinner />}
            Download config
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
