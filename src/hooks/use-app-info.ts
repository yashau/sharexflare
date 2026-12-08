import { useLoaderData } from "@tanstack/react-router"

/** The signed-in user, where files are served from, the viewer's time zone. */
export function useAppInfo() {
  return useLoaderData({ from: "__root__" })
}
