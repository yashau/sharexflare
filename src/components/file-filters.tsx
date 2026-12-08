import { useNavigate } from "@tanstack/react-router"
import { FilterIcon, LayoutGridIcon, ListIcon, SearchIcon, XIcon } from "lucide-react"
import * as React from "react"
import { DateRangePicker } from "@/components/date-range-picker"
import { KIND_ICONS } from "@/components/file-thumb"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { FileKind } from "@/lib/file-kind"
import { FILE_KINDS, KIND_LABELS } from "@/lib/file-kind"
import type { FileSort, FilesSearch } from "@/lib/schemas"
import type { Device } from "@/server/devices"

const SORT_ITEMS: Array<{ value: FileSort; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "largest", label: "Largest first" },
  { value: "smallest", label: "Smallest first" },
  { value: "name", label: "Name A–Z" },
]

/** The search box's text, written to the URL once typing pauses. */
function useDebouncedQuery(current: string | undefined) {
  const navigate = useNavigate({ from: "/" })
  const [value, setValue] = React.useState(current ?? "")

  // Follow the URL when it changes from elsewhere (back button, clear).
  const [seen, setSeen] = React.useState(current)
  if (seen !== current) {
    setSeen(current)
    setValue(current ?? "")
  }

  React.useEffect(() => {
    if (value === (current ?? "")) return
    const timer = setTimeout(() => {
      void navigate({
        search: (prev) => ({ ...prev, q: value.trim() || undefined, page: 1 }),
        replace: true,
      })
    }, 300)
    return () => clearTimeout(timer)
  }, [value, current, navigate])

  return [value, setValue] as const
}

function kindsLabel(kinds: ReadonlyArray<FileKind> | undefined): string {
  if (!kinds || kinds.length === 0) return "All types"
  if (kinds.length <= 2) return kinds.map((k) => KIND_LABELS[k]).join(", ")
  return `${kinds.length} types`
}

function KindFilter({ value }: { value: ReadonlyArray<FileKind> | undefined }) {
  const navigate = useNavigate({ from: "/" })
  const selected = new Set(value ?? [])
  const set = (kinds: Array<FileKind>) =>
    void navigate({
      search: (prev) => ({ ...prev, kinds: kinds.length > 0 ? kinds : undefined, page: 1 }),
    })
  const label = kindsLabel(value)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            aria-label={`File type: ${label}`}
            className="w-full min-w-0 justify-start font-normal data-[empty=true]:text-muted-foreground"
            data-empty={selected.size === 0}
          />
        }
      >
        <FilterIcon />
        <span className="truncate">{label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>File type</DropdownMenuLabel>
          {FILE_KINDS.map((kind) => {
            const Icon = KIND_ICONS[kind]
            return (
              <DropdownMenuCheckboxItem
                key={kind}
                checked={selected.has(kind)}
                closeOnClick={false}
                onCheckedChange={(checked) =>
                  set(FILE_KINDS.filter((k) => (k === kind ? checked : selected.has(k))))
                }
              >
                <Icon />
                {KIND_LABELS[kind]}
              </DropdownMenuCheckboxItem>
            )
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={selected.size === 0} onClick={() => set([])}>
            <XIcon />
            Show all types
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function FileFilters({
  search,
  devices,
}: {
  search: FilesSearch
  devices: ReadonlyArray<Device>
}) {
  const navigate = useNavigate({ from: "/" })
  const [q, setQ] = useDebouncedQuery(search.q)

  const deviceItems = [
    { value: "all", label: "All devices" },
    ...devices.map((d) => ({ value: d.id, label: d.name })),
    { value: "none", label: "Deleted devices" },
  ]
  // A device id from an old link whose device is gone shows as "All devices".
  const deviceValue = deviceItems.some((d) => d.value === search.device) ? search.device : "all"

  const filtered = Boolean(
    search.q || search.kinds?.length || search.from || search.to || search.device !== "all"
  )

  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto]">
      <InputGroup className="col-span-2 lg:col-span-1">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Search file names"
          placeholder="Search file names"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </InputGroup>

      <KindFilter value={search.kinds} />

      <Select
        items={deviceItems}
        value={deviceValue}
        onValueChange={(device) =>
          void navigate({ search: (prev) => ({ ...prev, device: device ?? "all", page: 1 }) })
        }
      >
        <SelectTrigger aria-label="Device" className="w-full min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All devices</SelectItem>
          {devices.length > 0 && <SelectSeparator />}
          {devices.map((d) => (
            <SelectItem key={d.id} value={d.id}>
              {d.name}
            </SelectItem>
          ))}
          <SelectSeparator />
          <SelectItem value="none">Deleted devices</SelectItem>
        </SelectContent>
      </Select>

      <DateRangePicker
        label="Uploaded"
        placeholder="Uploaded any time"
        value={{ from: search.from, to: search.to }}
        onChange={({ from, to }) =>
          void navigate({ search: (prev) => ({ ...prev, from, to, page: 1 }) })
        }
      />

      <Select
        items={SORT_ITEMS}
        value={search.sort}
        onValueChange={(sort) =>
          void navigate({ search: (prev) => ({ ...prev, sort: sort ?? "newest", page: 1 }) })
        }
      >
        <SelectTrigger aria-label="Sort" className="w-full min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORT_ITEMS.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="col-span-2 flex items-center justify-between gap-2 lg:col-span-1 2xl:justify-end">
        <Button
          variant="ghost"
          className={filtered ? undefined : "invisible"}
          onClick={() =>
            void navigate({
              search: (prev) => ({
                sort: prev.sort,
                view: prev.view,
                perPage: prev.perPage,
              }),
            })
          }
        >
          <XIcon />
          Reset
        </Button>
        <ToggleGroup
          variant="outline"
          value={[search.view]}
          onValueChange={(value) => {
            const view = value[0]
            if (view === "grid" || view === "list") {
              void navigate({ search: (prev) => ({ ...prev, view }), replace: true })
            }
          }}
          aria-label="View"
        >
          <ToggleGroupItem value="grid" aria-label="Grid view">
            <LayoutGridIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="list" aria-label="List view">
            <ListIcon />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
    </div>
  )
}
