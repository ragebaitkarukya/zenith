// A short Wikipedia summary with its lead picture.
export const revalidate = 86400

export type Wiki = { title: string; extract: string; thumb: string | null; href: string }

export async function GET(req: Request) {
    const t = new URL(req.url).searchParams.get("t")?.slice(0, 120)
    if (!t) return Response.json(null)
    try {
        const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, "_"))}`, {
            next: { revalidate: 86400 },
            headers: { "User-Agent": "Zenith sky viewer (educational project)" },
            signal: AbortSignal.timeout(8000),
        })
        if (!r.ok) throw new Error(String(r.status))
        const d = (await r.json()) as { type: string; title: string; extract: string; thumbnail?: { source: string }; content_urls?: { desktop?: { page?: string } } }
        if (d.type === "disambiguation") return Response.json(null)
        const out: Wiki = { title: d.title, extract: d.extract, thumb: d.thumbnail?.source ?? null, href: d.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(t)}` }
        return Response.json(out, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } })
    } catch {
        return Response.json(null, { headers: { "Cache-Control": "public, s-maxage=300" } })
    }
}
