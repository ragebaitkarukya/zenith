"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { OverheadSat, Pass, Place, SatMeta, WorkerIn, WorkerOut } from "./types"

/** Live data the globe reads every frame without re-rendering React. */
export type OrbitFeed = {
    /** Simulation clock: sim time = simBase + (performance.now() - perfBase) * warp. */
    simBase: number
    perfBase: number
    warp: number
    /** Two snapshots a short way apart; the globe draws in between them every frame. */
    prev: Float32Array | null
    next: Float32Array | null
    tPrev: number
    tNext: number
    above: Uint8Array | null
    ids: Int32Array | null
    issIndex: number
    /** Name, launch designator, period and inclination, in the same order as ids. */
    meta: SatMeta[] | null
    highlight: Set<number>
    version: number
}

export function simNow(f: OrbitFeed) {
    return f.simBase + (performance.now() - f.perfBase) * f.warp
}

export const ISS = 25544
export const TIANGONG = 48274

const HOUR = 3_600_000

async function getText(group: string) {
    const res = await fetch(`/api/tle?group=${group}`)
    if (!res.ok) throw new Error(await res.text())
    return res.text()
}

function idsOf(tle: string) {
    const out: number[] = []
    for (const line of tle.split(/\r?\n/)) if (line.startsWith("1 ")) out.push(Number(line.slice(2, 7)))
    return out
}

export function useOrbits(place: Place | null, selected: number | null) {
    const worker = useRef<Worker | null>(null)
    const feed = useRef<OrbitFeed>({
        simBase: Date.now(),
        perfBase: typeof performance !== "undefined" ? performance.now() : 0,
        warp: 1,
        prev: null,
        next: null,
        tPrev: 0,
        tNext: 0,
        above: null,
        ids: null,
        issIndex: -1,
        meta: null,
        highlight: new Set([ISS]),
        version: 0,
    })
    const [warp, setWarpState] = useState(1)
    const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
    const [count, setCount] = useState(0)
    const [overhead, setOverhead] = useState<OverheadSat[]>([])
    const [aboveCount, setAboveCount] = useState(0)
    const [passes, setPasses] = useState<Pass[] | null>(null)
    const [track, setTrack] = useState<Float32Array | null>(null)
    const notable = useRef<number[]>([])
    const placeRef = useRef(place)
    placeRef.current = place
    const lastUi = useRef(0)
    const selectedRef = useRef(selected ?? ISS)
    selectedRef.current = selected ?? ISS
    const [issKnown, setIssKnown] = useState(true)

    // Start the worker and load orbital elements once.
    useEffect(() => {
        const w = new Worker(new URL("../workers/orbits.worker.ts", import.meta.url), { type: "module" })
        worker.current = w
        let alive = true
        const send = (m: WorkerIn) => w.postMessage(m)
        w.onmessage = (ev: MessageEvent<WorkerOut>) => {
            const m = ev.data
            if (m.type === "ready") {
                feed.current.ids = m.ids
                feed.current.meta = m.meta
                feed.current.issIndex = m.ids.indexOf(ISS)
                setCount(m.count)
                setStatus("ready")
            } else if (m.type === "positions") {
                const f = feed.current
                if (f.next && f.next.length === m.pos.length) {
                    f.prev = f.next
                    f.tPrev = f.tNext
                } else {
                    f.prev = m.pos
                    f.tPrev = m.t - 1
                }
                f.next = m.pos
                f.tNext = m.t
                f.above = placeRef.current ? m.above : null
                f.version++
                const real = performance.now()
                if (real - lastUi.current > 1900) {
                    lastUi.current = real
                    setOverhead(m.overhead)
                    setAboveCount(m.aboveCount)
                }
            } else if (m.type === "passes") {
                if (m.key === keyOf(placeRef.current)) setPasses(m.list)
            } else if (m.type === "track") {
                // Ignore late replies for a satellite that's no longer selected.
                if (m.id === selectedRef.current) setTrack(m.pts.length ? m.pts : null)
            }
        }
        ;(async () => {
            try {
                // The full catalogue is the nice-to-have; the bright satellites and stations are enough to work.
                const [a, v, st] = await Promise.allSettled([getText("active"), getText("visual"), getText("stations")])
                if (!alive) return
                const active = a.status === "fulfilled" ? a.value : ""
                const visual = v.status === "fulfilled" ? v.value : ""
                const stations = st.status === "fulfilled" ? st.value : ""
                if (!active && !visual && !stations) throw new Error("no orbit data")
                notable.current = [...new Set([...idsOf(stations), ...idsOf(visual)])]
                setIssKnown(notable.current.includes(ISS))
                // Add anything notable that the full catalogue lacks (old rocket bodies, or all of it if it failed).
                const have = new Set(idsOf(active))
                const extra: string[] = []
                for (const text of [stations, visual]) {
                    const lines = text.split(/\r?\n/)
                    for (let i = 0; i + 2 < lines.length; i++) {
                        const id = Number(lines[i + 1]?.slice(2, 7))
                        if (lines[i + 1]?.startsWith("1 ") && !have.has(id)) {
                            have.add(id)
                            extra.push(lines[i], lines[i + 1], lines[i + 2])
                            i += 2
                        }
                    }
                }
                send({ type: "init", tles: active + "\n" + extra.join("\n") })
            } catch {
                if (alive) setStatus("error")
            }
        })()
        return () => {
            alive = false
            w.terminate()
        }
    }, [])

    // Positions a step ahead of the clock, so the globe always has a snapshot to move toward.
    useEffect(() => {
        if (status !== "ready") return
        const every = warp === 1 ? 1000 : 160
        const step = () => {
            const p = placeRef.current
            const t = simNow(feed.current) + every * warp
            worker.current?.postMessage({ type: "tick", t, obs: p ? { lat: p.lat, lon: p.lon, h: p.h } : undefined } satisfies WorkerIn)
        }
        step()
        const id = setInterval(step, every)
        return () => clearInterval(id)
    }, [status, warp])

    const setWarp = useCallback((w: number) => {
        const f = feed.current
        f.simBase = w === 1 ? Date.now() : simNow(f)
        f.perfBase = performance.now()
        f.warp = w
        // Old snapshots belong to another clock; start fresh.
        f.prev = f.next = null
        setWarpState(w)
    }, [])

    // Passes over the place: 12 hours back, 48 hours ahead.
    const refreshPasses = useCallback(() => {
        const p = placeRef.current
        if (!p || status !== "ready") return
        const now = Date.now()
        worker.current?.postMessage({
            type: "passes",
            key: keyOf(p),
            obs: { lat: p.lat, lon: p.lon, h: p.h },
            ids: notable.current,
            from: now - 12 * HOUR,
            to: now + 48 * HOUR,
            minEl: 10,
        } satisfies WorkerIn)
    }, [status])

    // Clear old passes only when the place changes, not on the hourly refresh.
    useEffect(() => setPasses(null), [place])

    useEffect(() => {
        refreshPasses()
        // Keep the 48-hour window current while the tab stays open.
        const id = setInterval(refreshPasses, 60 * 60 * 1000)
        return () => clearInterval(id)
    }, [place, refreshPasses])

    // Satellites the page is pointing at (a list on screen, the one under the pointer) glow too.
    const spot = useRef<number[]>([])
    const paint = useCallback(() => {
        feed.current.highlight = new Set([selectedRef.current, ...spot.current])
        feed.current.version++
    }, [])
    const spotlight = useCallback(
        (ids: number[]) => {
            spot.current = ids
            paint()
        },
        [paint],
    )

    // Orbit line and highlight for the selected satellite (the ISS by default).
    useEffect(() => {
        const id = selected ?? ISS
        paint()
        if (status !== "ready") return
        const ask = () => worker.current?.postMessage({ type: "track", id, t: simNow(feed.current) } satisfies WorkerIn)
        ask()
        const t = setInterval(ask, warp === 1 ? 60_000 : 1500)
        return () => clearInterval(t)
    }, [selected, status, warp, paint])

    return { feed, status, count, overhead, aboveCount, passes, track, refreshPasses, issKnown, warp, setWarp, spotlight }
}

function keyOf(p: Place | null) {
    return p ? `${p.id}:${p.lat}:${p.lon}` : ""
}
