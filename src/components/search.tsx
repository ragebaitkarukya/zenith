"use client"

import { useEffect, useId, useRef, useState } from "react"
import { searchPlaces, placeLabel } from "@/lib/places"
import type { Place } from "@/lib/types"

export default function Search({
    onPick,
    autoFocus,
    size = "lg",
}: {
    onPick: (p: Place) => void
    autoFocus?: boolean
    size?: "lg" | "sm"
}) {
    const [q, setQ] = useState("")
    const [items, setItems] = useState<Place[]>([])
    const [open, setOpen] = useState(false)
    const [active, setActive] = useState(0)
    const [state, setState] = useState<"idle" | "loading" | "error">("idle")
    const listId = useId()
    const input = useRef<HTMLInputElement>(null)

    useEffect(() => {
        const name = q.trim()
        if (name.length < 2) {
            setItems([])
            setState("idle")
            return
        }
        const ctl = new AbortController()
        setState("loading")
        // Never let Enter pick a result from the previous query.
        setItems([])
        const t = setTimeout(async () => {
            try {
                const r = await searchPlaces(name, ctl.signal)
                setItems(r)
                setActive(0)
                setState("idle")
            } catch (e) {
                if ((e as Error).name !== "AbortError") setState("error")
            }
        }, 200)
        return () => {
            clearTimeout(t)
            ctl.abort()
        }
    }, [q])

    const pick = (p: Place) => {
        onPick(p)
        setQ("")
        setItems([])
        setOpen(false)
        input.current?.blur()
    }

    const onKey = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowDown") {
            e.preventDefault()
            setOpen(true)
            setActive((a) => Math.min(a + 1, items.length - 1))
        } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
        } else if (e.key === "Enter" && items[active]) {
            e.preventDefault()
            pick(items[active])
        } else if (e.key === "Escape") {
            setOpen(false)
        }
    }

    const showList = open && q.trim().length >= 2
    const lg = size === "lg"

    return (
        <div className="relative">
            <div
                className={`flex items-center gap-3 rounded-2xl border border-[var(--line-2)] bg-white/[0.04] transition-colors focus-within:border-white/30 focus-within:bg-white/[0.06] ${lg ? "h-14 px-5" : "h-11 px-4"}`}
            >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="shrink-0 text-muted" aria-hidden>
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" strokeLinecap="round" />
                </svg>
                <input
                    ref={input}
                    value={q}
                    onChange={(e) => {
                        setQ(e.target.value)
                        setOpen(true)
                    }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setTimeout(() => setOpen(false), 120)}
                    onKeyDown={onKey}
                    autoFocus={autoFocus}
                    placeholder={lg ? "Search a town or city" : "Change place"}
                    aria-label="Search a town or city"
                    role="combobox"
                    aria-expanded={showList}
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={showList && items[active] ? `${listId}-${active}` : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="search"
                    className={`w-full bg-transparent text-ink outline-none placeholder:text-muted ${lg ? "text-[17px]" : "text-[15px]"}`}
                    style={{ fontSize: lg ? 17 : 16 }}
                />
                {state === "loading" && <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border border-white/20 border-t-white/70" aria-hidden />}
            </div>

            {showList && (
                <ul
                    id={listId}
                    role="listbox"
                    className="panel absolute inset-x-0 top-[calc(100%+8px)] z-30 max-h-[340px] overflow-auto rounded-2xl p-1.5 scroll-thin"
                >
                    {items.map((p, i) => (
                        <li
                            key={p.id}
                            id={`${listId}-${i}`}
                            role="option"
                            aria-selected={i === active}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pick(p)}
                            onMouseEnter={() => setActive(i)}
                            className={`flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-xl px-3.5 py-2.5 ${i === active ? "bg-white/[0.07]" : ""}`}
                        >
                            <span className="min-w-0">
                                <span className="block truncate text-[15px] text-ink">{p.name}</span>
                                <span className="block truncate text-[13px] text-muted">{placeLabel(p).split(", ").slice(1).join(", ") || " "}</span>
                            </span>
                            <span className="num shrink-0 font-mono text-[11px] text-muted">
                                {p.lat.toFixed(2)}°, {p.lon.toFixed(2)}°
                            </span>
                        </li>
                    ))}
                    {state === "idle" && items.length === 0 && <li className="px-3.5 py-3 text-[14px] text-muted">No places called “{q.trim()}”</li>}
                    {state === "error" && <li className="px-3.5 py-3 text-[14px] text-muted">Place search isn't answering. Try again in a moment.</li>}
                    {state === "loading" && items.length === 0 && <li className="px-3.5 py-3 text-[14px] text-muted">Searching…</li>}
                </ul>
            )}
        </div>
    )
}
