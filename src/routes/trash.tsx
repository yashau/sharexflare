import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import { FileBrowser } from "@/components/file-browser"
import { listDevicesFn, listFilesFn } from "@/functions"
import { loaderTimeZone } from "@/hooks/use-time-zone"
import { FILES_SEARCH_DEFAULTS, filesSearchSchema } from "@/lib/schemas"

export const Route = createFileRoute("/trash")({
  validateSearch: filesSearchSchema,
  search: { middlewares: [stripSearchParams(FILES_SEARCH_DEFAULTS)] },
  loaderDeps: ({ search: { view: _view, ...rest } }) => rest,
  loader: async ({ deps }) => {
    const [files, devices] = await Promise.all([
      listFilesFn({ data: { ...deps, trash: true, timeZone: loaderTimeZone() } }),
      listDevicesFn(),
    ])
    return { files, devices }
  },
  head: () => ({ meta: [{ title: "Trash · sharexflare" }] }),
  component: TrashPage,
})

function TrashPage() {
  const { files, devices } = Route.useLoaderData()
  return <FileBrowser mode="trash" files={files} devices={devices} search={Route.useSearch()} />
}
