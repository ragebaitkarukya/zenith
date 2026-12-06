// Orbital elements from CelesTrak. CelesTrak refuses a repeat download of the same group
// within two hours, so every good copy is cached on disk, and a snapshot taken at build
// time (public/tle) is the last resort. The response says which one it served.
import { promises as fs } from "node:fs"
import os from "node:os"
import path from "node:path"

const GROUPS = new Set(["active", "visual", "stations"])
const TTL = 2 * 60 * 60 * 1000
const memo = new Map<string, { at: number; body: string }>()
// After CelesTrak says no, wait before asking again, so a busy site never hammers it.
const COOLDOWN = 20 * 60 * 1000
const refusedAt = new Map<string, number>()
const cacheFile = (g: string) => path.join(os.tmpdir(), `zenith-tle-${g}.txt`)

export async function GET(req: Request) {
    const group = new URL(req.url).searchParams.get("group") ?? "active"
    if (!GROUPS.has(group)) return new Response("Unknown group", { status: 400 })

    const hit = memo.get(group) ?? (await fromDisk(group))
    if (hit && Date.now() - hit.at < TTL) return reply(hit.body, hit.at, "cache")

    const cooling = Date.now() - (refusedAt.get(group) ?? 0) < COOLDOWN
    try {
        if (cooling) throw new Error("cooling down")
        const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`, {
            cache: "no-store",
            signal: AbortSignal.timeout(20000),
        })
        const body = await res.text()
        if (!res.ok || !body.includes("\n1 ")) throw new Error(`CelesTrak ${res.status}`)
        const at = Date.now()
        memo.set(group, { at, body })
        fs.writeFile(cacheFile(group), body).catch(() => {})
        return reply(body, at, "celestrak")
    } catch {
        if (!cooling) refusedAt.set(group, Date.now())
        if (hit) return reply(hit.body, hit.at, "cache")
        // Last resort: the snapshot taken when the site was built.
        try {
            const snap = await fetch(new URL(`/tle/${group}.txt`, req.url), { cache: "no-store" })
            if (snap.ok) {
                const body = await snap.text()
                const at = Number(snap.headers.get("x-fetched-at")) || 0
                return reply(body, at, "snapshot")
            }
        } catch {}
        return new Response("Orbit data is unavailable right now", { status: 503 })
    }
}

async function fromDisk(group: string) {
    try {
        const f = cacheFile(group)
        const [body, st] = await Promise.all([fs.readFile(f, "utf8"), fs.stat(f)])
        const v = { at: st.mtimeMs, body }
        memo.set(group, v)
        return v
    } catch {
        return undefined
    }
}

function reply(body: string, at: number, source: string) {
    return new Response(body, {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, s-maxage=7200, stale-while-revalidate=86400",
            "X-Orbit-Source": source,
            "X-Fetched-At": String(Math.round(at)),
        },
    })
}
