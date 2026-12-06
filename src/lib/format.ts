// Times are always shown in the chosen place's own time zone.
export function fmtTime(t: number, tz: string) {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(t)
}

export function fmtDay(t: number, tz: string) {
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(t)
}

export function fmtDate(t: number, tz: string) {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: tz }).format(t)
}

export function fmtTz(t: number, tz: string) {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "short" }).formatToParts(t)
    return parts.find((p) => p.type === "timeZoneName")?.value ?? tz
}

/** "in 3 h 12 min", "in 8 min", "2 h ago" */
export function fmtRelative(t: number, now: number) {
    const d = t - now
    const a = Math.abs(d)
    const m = Math.round(a / 60_000)
    let s: string
    if (m < 1) s = "under a minute"
    else if (m < 60) s = `${m} min`
    else if (m < 48 * 60) {
        const h = Math.floor(m / 60)
        const r = m % 60
        s = r ? `${h} h ${r} min` : `${h} h`
    } else s = `${Math.round(m / 1440)} days`
    return d >= 0 ? `in ${s}` : `${s} ago`
}

export function fmtDuration(ms: number) {
    const s = Math.round(ms / 1000)
    const m = Math.floor(s / 60)
    return m ? `${m} min ${String(s % 60).padStart(2, "0")} s` : `${s} s`
}

export function compassShort(az: number) {
    const n = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    return n[Math.round((((az % 360) + 360) % 360) / 45) % 8]
}

export const nf = new Intl.NumberFormat("en-GB")

/** Friendlier names for the satellites people know. */
export function satName(name: string, id: number) {
    if (id === 25544) return "ISS"
    if (id === 48274) return "Tiangong"
    if (id === 20580) return "Hubble"
    return name
        .replace(/\s+/g, " ")
        .replace(/\bDEB\b/, "debris")
        .replace(/\bR\/B\b/, "rocket body")
}

export function satKind(name: string) {
    if (/STARLINK/.test(name)) return "Starlink"
    if (/ONEWEB/.test(name)) return "OneWeb"
    if (/\bDEB\b/.test(name)) return "Debris"
    if (/R\/B/.test(name)) return "Rocket body"
    if (/GPS|NAVSTAR|GLONASS|GALILEO|BEIDOU/.test(name)) return "Navigation"
    if (/NOAA|METEOR|GOES|FENGYUN|METOP/.test(name)) return "Weather"
    if (/ISS|CSS|TIANHE|ZARYA/.test(name)) return "Space station"
    return "Satellite"
}
