import { useRouter } from "@tanstack/react-router"
import * as React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { createDeviceFn, renameDeviceFn } from "@/functions"
import { downloadText } from "@/lib/download"
import { deviceNameSchema } from "@/lib/schemas"
import type { Device } from "@/server/devices"

/**
 * Adds a device (and downloads its ShareX config straight away), or renames
 * one. `device` undefined: closed; null: adding; a device: renaming it.
 */
export function DeviceFormDialog({
  device,
  onOpenChange,
}: {
  device: Device | null | undefined
  onOpenChange: (open: boolean) => void
}) {
  const open = device !== undefined
  const editing = device ?? null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Rename device" : "Add a device"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "The name is only shown here and in ShareX's uploader list. Its config keeps working."
              : "Each computer running ShareX gets its own device, with its own upload token. Its config downloads as soon as it is created."}
          </DialogDescription>
        </DialogHeader>
        {/* Keyed so the form starts fresh each time it opens. */}
        {open && (
          <DeviceForm
            key={editing?.id ?? "new"}
            device={editing}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function DeviceForm({ device, onDone }: { device: Device | null; onDone: () => void }) {
  const router = useRouter()
  const [name, setName] = React.useState(device?.name ?? "")
  const [error, setError] = React.useState<string | undefined>()
  const [pending, setPending] = React.useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const parsed = deviceNameSchema.safeParse(name)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message)
      return
    }
    setPending(true)
    try {
      if (device) {
        await renameDeviceFn({ data: { id: device.id, name: parsed.data } })
        toast.success(`Renamed to ${parsed.data}`)
      } else {
        const { config } = await createDeviceFn({ data: { name: parsed.data } })
        downloadText(config.fileName, config.contents)
        toast.success(`Added ${parsed.data}`, {
          description: `Open ${config.fileName} on that computer to import it into ShareX.`,
        })
      }
      onDone()
      await router.invalidate()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the device.")
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex min-w-0 flex-col gap-4" noValidate>
      <FieldGroup>
        <Field data-invalid={error !== undefined}>
          <FieldLabel htmlFor="device-name">Name</FieldLabel>
          <Input
            id="device-name"
            value={name}
            maxLength={64}
            autoComplete="off"
            autoFocus
            placeholder="Work laptop"
            aria-invalid={error !== undefined}
            onChange={(e) => {
              setName(e.target.value)
              setError(undefined)
            }}
          />
          {error ? (
            <FieldError>{error}</FieldError>
          ) : (
            <FieldDescription>Something that tells you which computer it is.</FieldDescription>
          )}
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          {device ? "Save" : "Add and download config"}
        </Button>
      </DialogFooter>
    </form>
  )
}
