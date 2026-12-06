// Recent spaceflight news for a topic, from the Spaceflight News API (no key).
export const revalidate = 1800

export type Article = { title: string; url: string; image: string | null; site: string; at: string; summary: string }

export async function GET(req: Request) {
    const q = new URL(req.url).searchParams.get("q")?.slice(0, 60) ?? ""
    const url = `https://api.spaceflightnewsapi.net/v4/articles/?limit=6&ordering=-published_at${q ? `&search=${encodeURIComponent(q)}` : ""}`
    try {
        const r = await fetch(url, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000) })
        if (!r.ok) throw new Error(String(r.status))
        const d = (await r.json()) as { results: { title: string; url: string; image_url: string | null; news_site: string; published_at: string; summary: string }[] }
        const out: Article[] = d.results.map((a) => ({ title: a.title, url: a.url, image: a.image_url || null, site: a.news_site, at: a.published_at, summary: a.summary }))
        return Response.json(out, { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400" } })
    } catch {
        return Response.json([], { status: 200, headers: { "Cache-Control": "public, s-maxage=120" } })
    }
}
