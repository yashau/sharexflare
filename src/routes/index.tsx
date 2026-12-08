import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import { FileBrowser } from "@/components/file-browser"
import { listDevicesFn, listFilesFn } from "@/functions"
import { loaderTimeZone } from "@/hooks/use-time-zone"
import { FILES_SEARCH_DEFAULTS, filesSearchSchema } from "@/lib/schemas"

export const Route = createFileRoute("/")({
  validateSearch: filesSearchSchema,
  search: { middlewares: [stripSearchParams(FILES_SEARCH_DEFAULTS)] },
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

function FilesPage() {
  const { files, devices } = Route.useLoaderData()
  return <FileBrowser mode="files" files={files} devices={devices} search={Route.useSearch()} />
}
