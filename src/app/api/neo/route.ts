// Near-Earth asteroid close approaches for the next 60 days, from NASA JPL's CAD API.
export async function GET() {
    const url =
        "https://ssd-api.jpl.nasa.gov/cad.api?date-min=now&date-max=%2B60&dist-max=0.05&diameter=true&fullname=true&sort=date"
    try {
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) })
        if (!res.ok) throw new Error(String(res.status))
        const json = (await res.json()) as { fields: string[]; data?: (string | null)[][] }
        const i = (k: string) => json.fields.indexOf(k)
        const rows = (json.data ?? []).map((r) => ({
            name: (r[i("fullname")] ?? r[i("des")] ?? "").trim(),
            date: r[i("cd")] ?? "",
            distAu: Number(r[i("dist")]),
            speedKms: Number(r[i("v_rel")]),
            h: r[i("h")] == null ? null : Number(r[i("h")]),
            diameterKm: r[i("diameter")] == null ? null : Number(r[i("diameter")]),
        }))
        return Response.json(rows, {
            headers: { "Cache-Control": "public, s-maxage=21600, stale-while-revalidate=86400" },
        })
    } catch {
        return Response.json([], { status: 503 })
    }
}
