import type { Place } from "./types"

type OmResult = {
    id: number
    name: string
    latitude: number
    longitude: number
    elevation?: number
    timezone?: string
    country?: string
    country_code?: string
    admin1?: string
    population?: number
}

/** Place suggestions from Open-Meteo's free geocoder (GeoNames data, no key). */
export async function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
    const name = q.trim()
    if (name.length < 2) return []
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=en&format=json`
    const res = await fetch(url, { signal })
    if (!res.ok) throw new Error("Place search is unavailable")
    const json = (await res.json()) as { results?: OmResult[] }
    return (json.results ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        admin1: r.admin1,
        country: r.country,
        countryCode: r.country_code,
        lat: r.latitude,
        lon: r.longitude,
        h: r.elevation ?? 0,
        timezone: r.timezone ?? "UTC",
        population: r.population,
    }))
}

export function placeLabel(p: Place) {
    return [p.name, p.admin1, p.country].filter((v, i, a) => v && a.indexOf(v) === i).join(", ")
}
