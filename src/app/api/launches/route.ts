// The next rocket launches worldwide, from Launch Library 2 (no key, 15 calls an hour, so cache hard).
export const revalidate = 3600

export type Launch = {
    id: string
    name: string
    mission: string | null
    description: string | null
    net: string
    status: string
    provider: string
    rocket: string
    pad: string
    location: string
    lat: number
    lon: number
    image: string | null
    watch: string | null
    info: string | null
}

type Raw = {
    id: string
    name: string
    net: string
    image: string | null
    status?: { abbrev?: string; name?: string }
    launch_service_provider?: { name?: string }
    rocket?: { configuration?: { full_name?: string; name?: string } }
    mission?: { name?: string; description?: string } | null
    pad?: { name?: string; latitude?: string; longitude?: string; location?: { name?: string } }
    vidURLs?: { url: string }[]
    infoURLs?: { url: string }[]
}

export async function GET() {
    try {
        const r = await fetch("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=8&mode=detailed&hide_recent_previous=true", {
            next: { revalidate: 3600 },
            signal: AbortSignal.timeout(10000),
        })
        if (!r.ok) throw new Error(String(r.status))
        const d = (await r.json()) as { results: Raw[] }
        const out: Launch[] = d.results.map((l) => ({
            id: l.id,
            name: l.name,
            mission: l.mission?.name ?? null,
            description: l.mission?.description ?? null,
            net: l.net,
            status: l.status?.abbrev ?? l.status?.name ?? "",
            provider: l.launch_service_provider?.name ?? "",
            rocket: l.rocket?.configuration?.full_name ?? l.rocket?.configuration?.name ?? "",
            pad: l.pad?.name ?? "",
            location: l.pad?.location?.name ?? "",
            lat: Number(l.pad?.latitude ?? 0),
            lon: Number(l.pad?.longitude ?? 0),
            image: l.image ?? null,
            watch: l.vidURLs?.[0]?.url ?? null,
            info: l.infoURLs?.[0]?.url ?? null,
        }))
        return Response.json(out, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } })
    } catch {
        return Response.json([], { headers: { "Cache-Control": "public, s-maxage=300" } })
    }
}
