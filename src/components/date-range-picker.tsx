/**
 * A booking-site style range picker: two months side by side (one on a
 * phone), the first click sets the start, the range follows the pointer, and
 * the second click sets the end and applies. Quick presets sit alongside.
 *
 * Values are calendar dates ("YYYY-MM-DD"), inclusive at both ends.
 */
import { CalendarIcon, XIcon } from "lucide-react"
import * as React from "react"
import type { DateRange } from "react-day-picker"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { useMediaQuery } from "@/hooks/use-media-query"
import { formatCalendarDate, localDateString, parseLocalDate } from "@/lib/time"

export interface DateRangeValue {
  from?: string
  to?: string
}

function startOfToday(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

function shift(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

const PRESETS: Array<{ label: string; range: (today: Date) => { from: Date; to: Date } }> = [
  { label: "Today", range: (t) => ({ from: t, to: t }) },
  { label: "Yesterday", range: (t) => ({ from: shift(t, -1), to: shift(t, -1) }) },
  { label: "Last 7 days", range: (t) => ({ from: shift(t, -6), to: t }) },
  { label: "Last 30 days", range: (t) => ({ from: shift(t, -29), to: t }) },
  {
    label: "This month",
    range: (t) => ({ from: new Date(t.getFullYear(), t.getMonth(), 1), to: t }),
  },
  {
    label: "Last month",
    range: (t) => ({
      from: new Date(t.getFullYear(), t.getMonth() - 1, 1),
      to: new Date(t.getFullYear(), t.getMonth(), 0),
    }),
  },
  { label: "This year", range: (t) => ({ from: new Date(t.getFullYear(), 0, 1), to: t }) },
]

export function formatRange(value: DateRangeValue): string | null {
  const year = new Date().getFullYear()
  if (value.from && value.to) {
    if (value.from === value.to) return formatCalendarDate(value.from, year)
    return `${formatCalendarDate(value.from, year)} – ${formatCalendarDate(value.to, year)}`
  }
  if (value.from) return `From ${formatCalendarDate(value.from, year)}`
  if (value.to) return `Until ${formatCalendarDate(value.to, year)}`
  return null
}

export function DateRangePicker({
  value,
  onChange,
  placeholder = "Any date",
  label,
}: {
  value: DateRangeValue
  onChange: (value: DateRangeValue) => void
  placeholder?: string
  /** An accessible name for the trigger. */
  label: string
}) {
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState<DateRange | undefined>()
  const gridRef = React.useRef<HTMLDivElement>(null)
  const [month, setMonth] = React.useState<Date>(() => startOfToday())
  const twoMonths = useMediaQuery("(min-width: 40rem)")

  const today = startOfToday()

  const openChange = (next: boolean) => {
    setOpen(next)
    if (!next) return
    const from = value.from ? parseLocalDate(value.from) : undefined
    const to = value.to ? parseLocalDate(value.to) : undefined
    setDraft(from || to ? { from, to } : undefined)
    // Past dates are what a created-at filter needs: end on this month.
    const anchor = to ?? from ?? today
    setMonth(
      twoMonths &&
        anchor.getMonth() === today.getMonth() &&
        anchor.getFullYear() === today.getFullYear()
        ? new Date(today.getFullYear(), today.getMonth() - 1, 1)
        : anchor
    )
  }

  const apply = (from: Date, to: Date) => {
    onChange({ from: localDateString(from), to: localDateString(to) })
    setOpen(false)
  }

  const onDayClick = (day: Date) => {
    const start = draft?.from
    if (!start || draft.to) {
      setDraft({ from: day, to: undefined })
    } else if (day < start) {
      setDraft({ from: day, to: undefined })
    } else {
      apply(start, day)
    }
  }

  const picking = draft?.from !== undefined && draft.to === undefined

  /**
   * Shades the days between the chosen start and the pointer. Done on the DOM,
   * not through state: the registry Calendar re-creates its day buttons on
   * every render, so a re-render per pointer move would swap the button out
   * from under a click and lose it.
   */
  const paintPreview = (hovered: Date | null) => {
    const start = picking ? localDateString(draft.from!) : null
    const end = hovered ? localDateString(hovered) : null
    for (const cell of gridRef.current?.querySelectorAll<HTMLElement>("td[data-day]") ?? []) {
      const day = cell.dataset.day!
      if (start !== null && end !== null && day > start && day <= end) {
        cell.dataset.preview = day === end ? "end" : "middle"
      } else {
        delete cell.dataset.preview
      }
    }
  }

  const text = formatRange(value)

  return (
    <div className="flex min-w-0 items-center">
      <Popover open={open} onOpenChange={openChange}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              aria-label={text ? `${label}: ${text}` : label}
              className="w-full min-w-0 justify-start font-normal data-[empty=true]:text-muted-foreground"
              data-empty={text === null}
            />
          }
        >
          <CalendarIcon />
          <span className="truncate">{text ?? placeholder}</span>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto max-w-[calc(100vw-2rem)] p-0">
          <div className="flex flex-col sm:flex-row">
            <div className="flex gap-1 overflow-hidden p-2 sm:w-36 sm:flex-col">
              <div className="grid w-full grid-cols-2 gap-1 sm:grid-cols-1">
                {PRESETS.map((preset) => (
                  <Button
                    key={preset.label}
                    variant="ghost"
                    size="sm"
                    className="justify-start"
                    onClick={() => {
                      const { from, to } = preset.range(today)
                      apply(from, to)
                    }}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
            <Separator orientation="vertical" className="hidden h-auto! sm:block" />
            <Separator className="sm:hidden" />
            <div
              ref={gridRef}
              className="flex flex-col [&_td[data-preview=end]]:rounded-r-(--cell-radius) [&_td[data-preview]]:bg-muted"
              onPointerLeave={() => paintPreview(null)}
            >
              <Calendar
                mode="range"
                selected={draft}
                onSelect={() => undefined}
                onDayClick={onDayClick}
                onDayMouseEnter={(day) => paintPreview(day)}
                month={month}
                onMonthChange={setMonth}
                numberOfMonths={twoMonths ? 2 : 1}
                disabled={{ after: today }}
                endMonth={today}
              />
              <Separator />
              <div className="flex items-center justify-between gap-2 p-2">
                <span className="truncate px-1 text-xs text-muted-foreground" aria-live="polite">
                  {picking ? "Now pick the end date" : "Pick a start date"}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onChange({})
                    setOpen(false)
                  }}
                >
                  Clear
                </Button>
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      {text !== null && (
        <Button
          variant="ghost"
          size="icon"
          className="ml-1 shrink-0"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => onChange({})}
        >
          <XIcon />
        </Button>
      )}
    </div>
  )
}
