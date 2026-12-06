// Pictures from the NASA Image and Video Library (no key).
export const revalidate = 86400

export type NasaImage = { title: string; id: string; thumb: string; date: string; center: string | null; href: string }

export async function GET(req: Request) {
    const q = new URL(req.url).searchParams.get("q")?.slice(0, 60) ?? "earth"
    try {
        const r = await fetch(`https://images-api.nasa.gov/search?media_type=image&page_size=12&q=${encodeURIComponent(q)}`, {
            next: { revalidate: 86400 },
            signal: AbortSignal.timeout(8000),
        })
        if (!r.ok) throw new Error(String(r.status))
        const d = (await r.json()) as {
            collection: { items: { data: { title: string; nasa_id: string; date_created: string; center?: string }[]; links?: { href: string; rel: string }[] }[] }
        }
        const out: NasaImage[] = d.collection.items
            .map((it) => {
                const m = it.data[0]
                const thumb = it.links?.find((l) => l.rel === "preview")?.href
                if (!m || !thumb) return null
                return { title: m.title, id: m.nasa_id, thumb: thumb.replace(/^http:/, "https:"), date: m.date_created, center: m.center ?? null, href: `https://images.nasa.gov/details/${encodeURIComponent(m.nasa_id)}` }
            })
            .filter((x): x is NasaImage => !!x)
            .slice(0, 6)
        return Response.json(out, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } })
    } catch {
        return Response.json([], { headers: { "Cache-Control": "public, s-maxage=120" } })
    }
}
