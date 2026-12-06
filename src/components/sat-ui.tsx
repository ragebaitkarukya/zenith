"use client"
// The satellite under the pointer, and the card for the one you clicked.
import { useEffect, useRef, useState } from "react"
import type { OrbitFeed } from "@/lib/use-orbits"
import { satLinks, satNow, wikiTitle, type SatNow } from "@/lib/catalog"
import { compass, } from "@/lib/sky"
import { fmtDay, fmtTime, nf, satName } from "@/lib/format"
import type { Pass, Place } from "@/lib/types"
import type { Wiki } from "@/app/api/wiki/route"
import { Ext, useJSON } from "./related"

/** Re-read a satellite's live numbers every so often while it's on screen. */
export function useSat(feed: React.RefObject<OrbitFeed>, id: number | null, every = 1000) {
    const [s, setS] = useState<SatNow | null>(null)
    useEffect(() => {
        if (id == null) {
            setS(null)
            return
        }
        const read = () => feed.current && setS(satNow(feed.current, id))
        read()
        const t = setInterval(read, every)
        return () => clearInterval(t)
    }, [feed, id, every])
    return s
}

const km = (v: number) => `${nf.format(Math.round(v))} km`

/** A small label that rides with the pointer while it's over a satellite. */
export function HoverTip({ feed, id }: { feed: React.RefObject<OrbitFeed>; id: number | null }) {
    const el = useRef<HTMLDivElement>(null)
    const [fine, setFine] = useState(false)
    const s = useSat(feed, fine ? id : null, 500)
    useEffect(() => setFine(window.matchMedia("(hover: hover) and (pointer: fine)").matches), [])
    useEffect(() => {
        const move = (e: PointerEvent) => {
            if (!el.current) return
            el.current.style.visibility = e.pointerType === "mouse" ? "visible" : "hidden"
            el.current.style.transform = `translate3d(${e.clientX + 16}px, ${e.clientY + 16}px, 0)`
        }
        window.addEventListener("pointermove", move, { passive: true })
        return () => window.removeEventListener("pointermove", move)
    }, [])
    const on = id != null && s
    if (!fine) return null
    return (
        <div ref={el} aria-hidden className="pointer-events-none fixed left-0 top-0 z-50 will-change-transform">
            <div
                className={`panel rounded-xl px-3 py-2 transition-[opacity,scale] duration-150 ease-[var(--ease-out)] origin-top-left ${on ? "scale-100 opacity-100" : "scale-95 opacity-0"}`}
            >
                {s && (
                    <>
                        <div className="text-[13px] text-ink">{satName(s.name, s.id)}</div>
                        <div className="num mt-0.5 font-mono text-[11px] text-muted">
                            {s.family?.name ?? "Satellite"} · {km(s.altKm)} up · {s.speedKms.toFixed(2)} km/s
                        </div>
                        <div className="mt-1 text-[11px] text-ice">{s.above ? "Above your horizon · " : ""}Click for details</div>
                    </>
                )}
            </div>
        </div>
    )
}

export function SatCard({
    feed,
    id,
    place,
    passes,
    now,
    onPass,
    onClose,
}: {
    feed: React.RefObject<OrbitFeed>
    id: number
    place: Place | null
    passes: Pass[] | null
    now: number
    onPass: (p: Pass) => void
    onClose: () => void
}) {
    const s = useSat(feed, id)
    const wiki = useJSON<Wiki | null>(s ? `/api/wiki?t=${encodeURIComponent(wikiTitle(s.name))}` : null)
    if (!s) return <div className="h-40 animate-pulse rounded-2xl bg-white/[0.04]" />
    const tz = place?.timezone ?? "UTC"
    const next = passes?.find((p) => p.id === id && p.end > now)
    const links = satLinks(s, place)
    const primary = links[0]
    const rows: [string, string][] = [
        ["Altitude", km(s.altKm)],
        ["Speed", `${s.speedKms.toFixed(2)} km/s`],
        ["Orbit", `${Math.round(s.periodMin)} min`],
        ["Inclination", `${s.inclDeg.toFixed(1)}°`],
        ["Launched", s.launched ? String(s.launched) : "—"],
        ["NORAD", String(s.id)],
    ]
    return (
        <div>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="num font-mono text-[11px] text-muted">
                        {s.lat >= 0 ? `${s.lat.toFixed(1)}° N` : `${(-s.lat).toFixed(1)}° S`}, {s.lon >= 0 ? `${s.lon.toFixed(1)}° E` : `${(-s.lon).toFixed(1)}° W`}
                        {s.above && <span className="ml-2 text-ice">above you now</span>}
                    </p>
                    <h2 className="mt-1 truncate text-[22px] font-medium tracking-[-0.02em]">{satName(s.name, s.id)}</h2>
                    <p className="text-[13px] text-muted">{s.family ? `${s.family.name} · ${s.family.operator}` : "Tracked by the US Space Force catalogue"}</p>
                </div>
                <button
                    onClick={onClose}
                    className="press -m-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-white/[0.06] hover:text-ink"
                    aria-label="Close satellite details"
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                        <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                </button>
            </div>

            <dl className="num mt-4 grid grid-cols-3 gap-2 font-mono text-[12px]">
                {rows.map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
                        <dt className="font-sans text-[11px] text-muted">{k}</dt>
                        <dd className="mt-1 whitespace-nowrap text-[13px] text-ink sm:text-[14px]">{v}</dd>
                    </div>
                ))}
            </dl>

            {next && (
                <button onClick={() => onPass(next)} className="press-row row-hover -mx-2 mt-3 flex w-[calc(100%+16px)] items-center justify-between rounded-xl px-2 py-2 text-left">
                    <span>
                        <span className="block text-[12px] text-muted">Next over {place?.name ?? "you"}</span>
                        <span className="num text-[14px] text-ink">
                            {fmtDay(next.start, tz)} {fmtTime(next.start, tz)} · from the {compass(next.startAz)} · {Math.round(next.maxEl)}° high
                        </span>
                    </span>
                    <span aria-hidden className="text-muted">
                        →
                    </span>
                </button>
            )}

            {wiki && (
                <div className="mt-4 flex gap-3 border-t border-[var(--line)] pt-4">
                    {wiki.thumb && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={wiki.thumb} alt="" referrerPolicy="no-referrer" className="h-16 w-16 shrink-0 rounded-lg bg-white/[0.04] object-cover" />
                    )}
                    <p className="line-clamp-4 text-[13px] leading-[1.55] text-ink-2">{wiki.extract}</p>
                </div>
            )}

            <Ext
                href={primary.href}
                className="press group mt-5 flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-4 text-[14px] font-medium text-bg hover:bg-white"
            >
                Visit {primary.label}
                <span aria-hidden className="transition-transform duration-200 group-hover:-translate-y-px group-hover:translate-x-0.5">
                    ↗
                </span>
            </Ext>
            <ul className="mt-3 flex flex-wrap gap-2">
                {links.slice(1).map((l) => (
                    <li key={l.href}>
                        <Ext
                            href={l.href}
                            className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--line)] px-3 text-[12px] text-ink-2 hover:border-white/25 hover:text-ink"
                        >
                            {l.label} <span aria-hidden>↗</span>
                        </Ext>
                    </li>
                ))}
            </ul>
        </div>
    )
}
