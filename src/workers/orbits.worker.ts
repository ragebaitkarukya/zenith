/// <reference lib="webworker" />
// Runs SGP4 off the main thread: live positions for every tracked object,
// pass predictions for one place, and the ground track of a selected satellite.
import {
    twoline2satrec,
    propagate,
    gstime,
    eciToEcf,
    ecfToLookAngles,
    sunPos,
    shadowFraction,
    jday,
    type SatRec,
    type GeodeticLocation,
} from "satellite.js"
import type { Obs, Pass, OverheadSat, WorkerIn, WorkerOut } from "@/lib/types"

const R = 6371
const DEG = 180 / Math.PI

let sats: { id: number; name: string; cospar: string; rec: SatRec }[] = []
const byId = new Map<number, number>()

function parse(text: string) {
    const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean)
    const out: typeof sats = []
    const seen = new Set<number>()
    for (let i = 0; i + 2 < lines.length; i += 3) {
        const name = lines[i].trim()
        const l1 = lines[i + 1]
        const l2 = lines[i + 2]
        if (!l1?.startsWith("1 ") || !l2?.startsWith("2 ")) {
            // Realign if the file has a stray line.
            i -= 2
            continue
        }
        const id = Number(l1.slice(2, 7))
        if (seen.has(id)) continue
        try {
            const rec = twoline2satrec(l1, l2)
            seen.add(id)
            out.push({ id, name, cospar: l1.slice(9, 17).trim(), rec })
        } catch {
            /* skip malformed element sets */
        }
    }
    return out
}

function geo(o: Obs): GeodeticLocation {
    return { latitude: o.lat / DEG, longitude: o.lon / DEG, height: o.h / 1000 }
}

function look(rec: SatRec, date: Date, obs: GeodeticLocation, gmst?: number) {
    const pv = propagate(rec, date)
    if (!pv || typeof pv.position !== "object") return null
    const g = gmst ?? gstime(date)
    const ecf = eciToEcf(pv.position, g)
    const la = ecfToLookAngles(obs, ecf)
    return { az: la.azimuth * DEG, el: la.elevation * DEG, range: la.rangeSat, eci: pv.position, ecf }
}

function sunAt(date: Date) {
    const jd = jday(date)
    return sunPos(jd).rsun
}

/** Sun elevation in degrees for the observer. */
function sunElevation(date: Date, obs: GeodeticLocation) {
    const s = sunAt(date)
    const AU = 149597870.7
    const g = gstime(date)
    const ecf = eciToEcf({ x: s.x * AU, y: s.y * AU, z: s.z * AU }, g)
    return ecfToLookAngles(obs, ecf).elevation * DEG
}

function sunlit(eci: { x: number; y: number; z: number }, date: Date) {
    return shadowFraction(sunAt(date), eci) < 0.5
}

// ── Live positions ────────────────────────────────────────────────

function tick(t: number, o?: Obs) {
    const date = new Date(t)
    const g = gstime(date)
    const n = sats.length
    const pos = new Float32Array(n * 3)
    const above = new Uint8Array(n)
    const obs = o ? geo(o) : null
    const overhead: OverheadSat[] = []
    for (let i = 0; i < n; i++) {
        const pv = propagate(sats[i].rec, date)
        if (!pv || typeof pv.position !== "object") {
            pos[i * 3] = pos[i * 3 + 1] = pos[i * 3 + 2] = 0
            continue
        }
        const e = eciToEcf(pv.position, g)
        // ECF (x, y, z) → scene (x, z, -y), in Earth radii.
        pos[i * 3] = e.x / R
        pos[i * 3 + 1] = e.z / R
        pos[i * 3 + 2] = -e.y / R
        if (obs) {
            const la = ecfToLookAngles(obs, e)
            const el = la.elevation * DEG
            if (el > 0) {
                above[i] = 1
                if (el > 10)
                    overhead.push({
                        id: sats[i].id,
                        name: sats[i].name,
                        az: la.azimuth * DEG,
                        el,
                        rangeKm: la.rangeSat,
                        altKm: Math.hypot(e.x, e.y, e.z) - R,
                    })
            }
        }
    }
    overhead.sort((a, b) => b.el - a.el)
    const aboveCount = above.reduce((s, v) => s + v, 0)
    return { pos, above, overhead: overhead.slice(0, 40), aboveCount }
}

// ── Passes ────────────────────────────────────────────────────────

const STEP = 60_000

function passesFor(idx: number, obs: GeodeticLocation, from: number, to: number, minEl: number): Pass[] {
    const { rec, id, name } = sats[idx]
    const out: Pass[] = []
    const elAt = (t: number) => look(rec, new Date(t), obs)?.el ?? -90

    // Refine a horizon crossing between a (below) and b (above), or the reverse.
    const cross = (a: number, b: number) => {
        let lo = a
        let hi = b
        const up = elAt(a) < 0
        for (let k = 0; k < 14; k++) {
            const m = (lo + hi) / 2
            if (elAt(m) < 0 === up) lo = m
            else hi = m
        }
        return Math.round((lo + hi) / 2)
    }

    let prev = elAt(from)
    let start: number | null = prev > 0 ? from : null
    for (let t = from + STEP; t <= to; t += STEP) {
        const el = elAt(t)
        if (prev <= 0 && el > 0) start = cross(t - STEP, t)
        if (prev > 0 && el <= 0 && start != null) {
            const end = cross(t - STEP, t)
            const p = describe(rec, id, name, obs, start, end)
            if (p && p.maxEl >= minEl) out.push(p)
            start = null
        }
        prev = el
    }
    return out
}

function describe(rec: SatRec, id: number, name: string, obs: GeodeticLocation, start: number, end: number): Pass | null {
    const span = end - start
    if (span < 30_000) return null
    const samples = Math.min(90, Math.max(12, Math.round(span / 10_000)))
    const path: [number, number, number][] = []
    let peak = start
    let maxEl = -90
    let visStart: number | null = null
    let visEnd: number | null = null
    for (let k = 0; k <= samples; k++) {
        const t = start + (span * k) / samples
        const d = new Date(t)
        const l = look(rec, d, obs)
        if (!l) continue
        path.push([round(l.az, 1), round(Math.max(l.el, 0), 1), Math.round(t)])
        if (l.el > maxEl) {
            maxEl = l.el
            peak = t
        }
        if (l.el > 0 && sunElevation(d, obs) < -6 && sunlit(l.eci, d)) {
            if (visStart == null) visStart = t
            visEnd = t
        }
    }
    if (path.length < 2) return null
    const first = path[0]
    const last = path[path.length - 1]
    const top = path.reduce((a, b) => (b[1] > a[1] ? b : a))
    return {
        id,
        name,
        start,
        peak: Math.round(peak),
        end,
        maxEl: round(maxEl, 1),
        startAz: first[0],
        peakAz: top[0],
        endAz: last[0],
        visible: visStart != null,
        visStart,
        visEnd,
        path,
    }
}

function round(v: number, d: number) {
    const f = 10 ** d
    return Math.round(v * f) / f
}

// ── Ground track ──────────────────────────────────────────────────

function track(id: number, t: number) {
    const idx = byId.get(id)
    if (idx == null) return new Float32Array(0)
    const rec = sats[idx].rec
    // One full orbit centred on now.
    const period = ((2 * Math.PI) / rec.no) * 60_000
    const n = 160
    const pts = new Float32Array((n + 1) * 3)
    for (let k = 0; k <= n; k++) {
        const tt = t - period / 2 + (period * k) / n
        const d = new Date(tt)
        const pv = propagate(rec, d)
        if (!pv || typeof pv.position !== "object") continue
        const e = eciToEcf(pv.position, gstime(d))
        pts[k * 3] = e.x / R
        pts[k * 3 + 1] = e.z / R
        pts[k * 3 + 2] = -e.y / R
    }
    return pts
}

// ── Messages ──────────────────────────────────────────────────────

const post = (m: WorkerOut, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, transfer)

self.onmessage = (ev: MessageEvent<WorkerIn>) => {
    const m = ev.data
    if (m.type === "init") {
        sats = parse(m.tles)
        byId.clear()
        sats.forEach((s, i) => byId.set(s.id, i))
        post({
            type: "ready",
            count: sats.length,
            ids: Int32Array.from(sats.map((s) => s.id)),
            meta: sats.map((s) => ({ name: s.name, cospar: s.cospar, periodMin: (2 * Math.PI) / s.rec.no, inclDeg: s.rec.inclo * DEG })),
        })
    } else if (m.type === "tick") {
        const r = tick(m.t, m.obs)
        post({ type: "positions", t: m.t, pos: r.pos, above: r.above, overhead: r.overhead, aboveCount: r.aboveCount }, [
            r.pos.buffer,
            r.above.buffer,
        ])
    } else if (m.type === "passes") {
        const obs = geo(m.obs)
        const list: Pass[] = []
        for (const id of m.ids) {
            const idx = byId.get(id)
            if (idx == null) continue
            list.push(...passesFor(idx, obs, m.from, m.to, m.minEl))
        }
        list.sort((a, b) => a.start - b.start)
        post({ type: "passes", key: m.key, list })
    } else if (m.type === "track") {
        const pts = track(m.id, m.t)
        post({ type: "track", id: m.id, pts }, [pts.buffer])
    }
}
