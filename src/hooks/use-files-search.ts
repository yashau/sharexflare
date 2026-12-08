import { useNavigate } from "@tanstack/react-router"
import * as React from "react"
import type { FilesSearch } from "@/lib/schemas"

/**
 * Updates the current route's search params. The Files and Trash pages share
 * one search schema, so their filters, pagination and views are written once.
 */
export function useSetFilesSearch() {
  const navigate = useNavigate()
  return React.useCallback(
    (update: (prev: FilesSearch) => Partial<FilesSearch>, opts: { replace?: boolean } = {}) =>
      void navigate({ to: ".", search: update as never, replace: opts.replace }),
    [navigate]
  )
}
