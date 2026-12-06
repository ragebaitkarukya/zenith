"use client"
// The next rockets off the pad, anywhere on Earth. The globe turns to whichever one you're looking at.
import { useEffect, useState } from "react"
import type { Launch } from "@/app/api/launches/route"
import { fmtDay, fmtTime } from "@/lib/format"
import { Ext } from "./related"

function until(ms: number) {
    if (ms <= 0) return "Lifting off"
    const d = Math.floor(ms / 86_400_000)
    const h = Math.floor((ms % 86_400_000) / 3_600_000)
    const m = Math.floor((ms % 3_600_000) / 60_000)
    const s = Math.floor((ms % 60_000) / 1000)
    const p = (n: number) => String(n).padStart(2, "0")
    return d ? `T− ${d}d ${p(h)}h ${p(m)}m` : `T− ${p(h)}:${p(m)}:${p(s)}`
}

export default function Launches({ list, tz, active, onActive }: { list: Launch[] | null; tz: string; active: number; onActive: (i: number) => void }) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(t)
    }, [])
    const lead = list?.[active]
    return (
        <>
            <p data-rise className="font-mono text-[12px] text-accent">
                Off the pad next
            </p>
            {!list ? (
                <div data-rise className="mt-6 h-40 animate-pulse rounded-2xl bg-white/[0.04]" />
            ) : !lead ? (
                <p data-rise className="mt-6 text-[16px] text-ink-2">
                    The launch schedule isn’t answering right now.
                </p>
            ) : (
                <>
                    <h2 key={lead.id} className="animate-[rise_600ms_var(--ease-out)] mt-4 text-[clamp(34px,4.2vw,56px)] font-medium leading-[1.02] tracking-[-0.035em]">
                        {lead.mission ?? lead.name}
                    </h2>
                    <p data-rise className="mt-3 text-[16px] text-ink-2">
                        {lead.rocket} · {lead.provider}
                    </p>
                    <p data-rise className="num mt-6 font-mono text-[clamp(30px,3.4vw,44px)] leading-none tracking-[-0.02em] text-accent">
                        {until(new Date(lead.net).getTime() - now)}
                    </p>
                    <p data-rise className="num mt-3 font-mono text-[12px] text-muted">
                        {fmtDay(new Date(lead.net).getTime(), tz)} {fmtTime(new Date(lead.net).getTime(), tz)} your time · {lead.status} · {lead.pad}, {lead.location}
                    </p>
                    {lead.description && (
                        <p data-rise className="mt-4 line-clamp-4 max-w-[48ch] text-[15px] leading-[1.6] text-ink-2">
                            {lead.description}
                        </p>
                    )}
                    <div data-rise className="mt-5 flex flex-wrap gap-2">
                        {lead.watch && (
                            <Ext href={lead.watch} className="press group inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-[14px] font-medium text-bg hover:bg-white">
                                Watch the launch <span aria-hidden>↗</span>
                            </Ext>
                        )}
                        <Ext
                            href={lead.info ?? `https://www.google.com/search?q=${encodeURIComponent(lead.name)}`}
                            className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--line-2)] px-4 text-[14px] text-ink hover:border-white/40"
                        >
                            Mission page <span aria-hidden>↗</span>
                        </Ext>
                    </div>
                    <ul data-rise className="scroll-x -mx-6 mt-8 flex snap-x gap-3 overflow-x-auto px-6 pb-2 sm:-mx-10 sm:px-10 lg:mx-0 lg:px-0">
                        {list.map((l, i) => (
                            <li key={l.id} className="shrink-0 snap-start">
                                <button
                                    onClick={() => onActive(i)}
                                    onMouseEnter={() => onActive(i)}
                                    aria-pressed={i === active}
                                    className={`press-card group/card flex w-[200px] flex-col overflow-hidden rounded-2xl border text-left backdrop-blur-md ${i === active ? "border-white/30 bg-white/[0.07]" : "border-[var(--line)] bg-[rgb(12_16_26/0.6)]"}`}
                                >
                                    <span className="block aspect-[16/9] overflow-hidden bg-white/[0.03]">
                                        {l.image && (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={l.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-500 ease-[var(--ease-out)] group-hover/card:scale-[1.04]" />
                                        )}
                                    </span>
                                    <span className="p-3">
                                        <span className="num block font-mono text-[11px] text-muted">{fmtDay(new Date(l.net).getTime(), tz)}</span>
                                        <span className="mt-0.5 line-clamp-1 block text-[13px] text-ink">{l.mission ?? l.name}</span>
                                        <span className="line-clamp-1 block text-[12px] text-muted">{l.location}</span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </>
    )
}
