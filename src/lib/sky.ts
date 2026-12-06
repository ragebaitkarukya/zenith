// Everything about the sky that doesn't need orbital elements: Sun, Moon, planets,
// meteor showers, eclipses and seasons, worked out for one place with astronomy-engine.
import * as A from "astronomy-engine"
import type { Place } from "./types"

const HOUR = 3_600_000
const DAY = 24 * HOUR

export type SkyEvent = {
    id: string
    kind: "shower" | "moon" | "eclipse" | "season" | "asteroid"
    title: string
    at: number
    /** Optional end of the window, e.g. a shower's active period. */
    until?: number
    detail: string
    /** How good it looks from this place, 0 to 1, for sorting and the meter. */
    score?: number
    tag?: string
}

const observer = (p: Place) => new A.Observer(p.lat, p.lon, p.h)

// ── Sun and Moon ──────────────────────────────────────────────────

export function sunTimes(p: Place, now: number) {
    const o = observer(p)
    // Start a little before now so today's sunset is found even if it already happened.
    const from = new Date(now - 12 * HOUR)
    const set = A.SearchRiseSet(A.Body.Sun, o, -1, from, 2)
    const base = set ? set.date : new Date(now)
    const rise = A.SearchRiseSet(A.Body.Sun, o, +1, base, 2)
    const dusk = A.SearchAltitude(A.Body.Sun, o, -1, base, 2, -18)
    const dawn = A.SearchAltitude(A.Body.Sun, o, +1, base, 2, -18)
    const sunAlt = altitudeOf(A.Body.Sun, o, new Date(now))
    return {
        sunset: set?.date.getTime() ?? null,
        sunrise: rise?.date.getTime() ?? null,
        dusk: dusk?.date.getTime() ?? null,
        dawn: dawn?.date.getTime() ?? null,
        sunAlt,
    }
}

export function moonNow(p: Place, now: number) {
    const o = observer(p)
    const d = new Date(now)
    const phase = A.MoonPhase(d)
    const illum = A.Illumination(A.Body.Moon, d).phase_fraction
    const rise = A.SearchRiseSet(A.Body.Moon, o, +1, d, 2)
    const set = A.SearchRiseSet(A.Body.Moon, o, -1, d, 2)
    return {
        phase,
        illum,
        name: phaseName(phase),
        alt: altitudeOf(A.Body.Moon, o, d),
        rise: rise?.date.getTime() ?? null,
        set: set?.date.getTime() ?? null,
    }
}

export function phaseName(deg: number) {
    if (deg < 6 || deg > 354) return "New moon"
    if (deg < 84) return "Waxing crescent"
    if (deg < 96) return "First quarter"
    if (deg < 174) return "Waxing gibbous"
    if (deg < 186) return "Full moon"
    if (deg < 264) return "Waning gibbous"
    if (deg < 276) return "Last quarter"
    return "Waning crescent"
}

function altitudeOf(body: A.Body, o: A.Observer, d: Date) {
    const eq = A.Equator(body, d, o, true, true)
    return A.Horizon(d, o, eq.ra, eq.dec, "normal").altitude
}

// ── Planets tonight ───────────────────────────────────────────────

const PLANETS: [A.Body, string][] = [
    [A.Body.Mercury, "Mercury"],
    [A.Body.Venus, "Venus"],
    [A.Body.Mars, "Mars"],
    [A.Body.Jupiter, "Jupiter"],
    [A.Body.Saturn, "Saturn"],
]

export type PlanetTonight = { name: string; bestAt: number; alt: number; az: number; mag: number; dir: string }

export function planetsTonight(p: Place, now: number): PlanetTonight[] {
    const o = observer(p)
    const { start, end } = darkWindow(p, now)
    const out: PlanetTonight[] = []
    for (const [body, name] of PLANETS) {
        let best = { t: 0, alt: -90, az: 0 }
        for (let t = start; t <= end; t += 15 * 60_000) {
            const d = new Date(t)
            const eq = A.Equator(body, d, o, true, true)
            const hz = A.Horizon(d, o, eq.ra, eq.dec, "normal")
            if (hz.altitude > best.alt) best = { t, alt: hz.altitude, az: hz.azimuth }
        }
        if (best.alt < 8) continue
        out.push({
            name,
            bestAt: best.t,
            alt: best.alt,
            az: best.az,
            mag: A.Illumination(body, new Date(best.t)).mag,
            dir: compass(best.az),
        })
    }
    return out.sort((a, b) => a.mag - b.mag)
}

/** The stretch of tonight when the Sun is at least 6° below the horizon. */
export function darkWindow(p: Place, now: number) {
    const o = observer(p)
    const d = new Date(now)
    const sunAlt = altitudeOf(A.Body.Sun, o, d)
    const start = sunAlt < -6 ? now : (A.SearchAltitude(A.Body.Sun, o, -1, d, 1.5, -6)?.date.getTime() ?? now)
    const end = A.SearchAltitude(A.Body.Sun, o, +1, new Date(start), 1.5, -6)?.date.getTime() ?? start + 10 * HOUR
    return { start, end }
}

export function compass(az: number) {
    const names = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"]
    return names[Math.round((((az % 360) + 360) % 360) / 45) % 8]
}

// ── Meteor showers ────────────────────────────────────────────────
// IAU major showers. `night` is the evening the peak night begins (month, day);
// `from` and `to` are the usual active dates. Radiant in RA hours and Dec degrees.

type Shower = {
    name: string
    night: [number, number]
    from: [number, number]
    to: [number, number]
    zhr: number
    ra: number
    dec: number
    speed: number
    parent: string
}

export const SHOWERS: Shower[] = [
    { name: "Quadrantids", night: [1, 3], from: [12, 26], to: [1, 16], zhr: 110, ra: 15.33, dec: 49, speed: 41, parent: "asteroid 2003 EH1" },
    { name: "Lyrids", night: [4, 21], from: [4, 14], to: [4, 30], zhr: 18, ra: 18.07, dec: 34, speed: 49, parent: "comet Thatcher" },
    { name: "Eta Aquariids", night: [5, 5], from: [4, 19], to: [5, 28], zhr: 50, ra: 22.53, dec: -1, speed: 66, parent: "comet Halley" },
    { name: "Southern Delta Aquariids", night: [7, 29], from: [7, 12], to: [8, 23], zhr: 25, ra: 22.67, dec: -16, speed: 41, parent: "comet 96P/Machholz" },
    { name: "Perseids", night: [8, 12], from: [7, 17], to: [8, 24], zhr: 100, ra: 3.2, dec: 58, speed: 59, parent: "comet Swift–Tuttle" },
    { name: "Draconids", night: [10, 8], from: [10, 6], to: [10, 10], zhr: 10, ra: 17.47, dec: 54, speed: 20, parent: "comet Giacobini–Zinner" },
    { name: "Orionids", night: [10, 20], from: [10, 2], to: [11, 7], zhr: 20, ra: 6.33, dec: 16, speed: 66, parent: "comet Halley" },
    { name: "Leonids", night: [11, 16], from: [11, 6], to: [11, 30], zhr: 15, ra: 10.27, dec: 22, speed: 71, parent: "comet Tempel–Tuttle" },
    { name: "Geminids", night: [12, 13], from: [12, 4], to: [12, 20], zhr: 150, ra: 7.47, dec: 33, speed: 35, parent: "asteroid 3200 Phaethon" },
    { name: "Ursids", night: [12, 21], from: [12, 17], to: [12, 26], zhr: 10, ra: 14.47, dec: 76, speed: 33, parent: "comet 8P/Tuttle" },
]

export type ShowerForecast = {
    name: string
    /** Evening the peak night starts, as UTC ms at local solar 17:00. */
    nightStart: number
    activeFrom: number
    activeTo: number
    bestAt: number | null
    radiantAlt: number
    /** Meteors an hour you might see from a dark site at the best time. */
    rate: number
    zhr: number
    moonIllum: number
    moonUpAtBest: boolean
    speed: number
    parent: string
    dir: string
    active: boolean
}

export function showerForecasts(p: Place, now: number, horizonDays = 400): ShowerForecast[] {
    const o = observer(p)
    const y = new Date(now).getUTCFullYear()
    const out: ShowerForecast[] = []
    for (const s of SHOWERS) {
        for (const year of [y - 1, y, y + 1]) {
            const nightStart = solarTime(year, s.night, 17, p.lon)
            const activeFrom = solarTime(s.from[0] > s.night[0] ? year - 1 : year, s.from, 0, p.lon)
            const activeTo = solarTime(s.to[0] < s.night[0] ? year + 1 : year, s.to, 24, p.lon)
            if (activeTo < now || nightStart > now + horizonDays * DAY) continue
            if (nightStart + 14 * HOUR < now && !(now < activeTo)) continue

            // Best moment: radiant highest while the sky is properly dark.
            let best: { t: number; alt: number; az: number } | null = null
            for (let t = nightStart; t <= nightStart + 14 * HOUR; t += 10 * 60_000) {
                const d = new Date(t)
                if (altitudeOf(A.Body.Sun, o, d) > -12) continue
                const hz = A.Horizon(d, o, s.ra, s.dec, "normal")
                if (!best || hz.altitude > best.alt) best = { t, alt: hz.altitude, az: hz.azimuth }
            }
            const bestAt = best?.t ?? null
            const alt = best?.alt ?? -90
            const moonIllum = A.Illumination(A.Body.Moon, new Date(bestAt ?? nightStart)).phase_fraction
            const moonUp = bestAt ? altitudeOf(A.Body.Moon, o, new Date(bestAt)) > 0 : false
            const moonPenalty = moonUp ? 1 - 0.6 * moonIllum : 1
            const rate = alt > 0 ? Math.round(s.zhr * Math.sin((alt * Math.PI) / 180) * moonPenalty) : 0
            out.push({
                name: s.name,
                nightStart,
                activeFrom,
                activeTo,
                bestAt,
                radiantAlt: alt,
                rate,
                zhr: s.zhr,
                moonIllum,
                moonUpAtBest: moonUp,
                speed: s.speed,
                parent: s.parent,
                dir: best ? compass(best.az) : "",
                active: now >= activeFrom && now <= activeTo,
            })
            break
        }
    }
    return out.sort((a, b) => a.nightStart - b.nightStart)
}

/** UTC ms for a local mean solar hour on a month/day, from longitude alone. */
function solarTime(year: number, [m, d]: [number, number], hour: number, lon: number) {
    return Date.UTC(year, m - 1, d, 0, 0, 0) + hour * HOUR - (lon / 15) * HOUR
}

// ── Calendar of events ────────────────────────────────────────────

export function upcomingEvents(p: Place, now: number): SkyEvent[] {
    const o = observer(p)
    const events: SkyEvent[] = []
    const until = now + 120 * DAY

    // Moon quarters
    let q = A.SearchMoonQuarter(new Date(now))
    for (let i = 0; i < 6 && q.time.date.getTime() < until; i++) {
        const names = ["New moon", "First quarter", "Full moon", "Last quarter"]
        events.push({
            id: `moon-${q.time.date.getTime()}`,
            kind: "moon",
            title: names[q.quarter],
            at: q.time.date.getTime(),
            detail:
                q.quarter === 0
                    ? "The darkest nights of the month. Best for faint meteors and the Milky Way."
                    : q.quarter === 2
                      ? "Bright all night. Faint stars and meteors get washed out."
                      : "Half lit. Up for half the night.",
        })
        q = A.NextMoonQuarter(q)
    }

    // Lunar eclipses in the next two years, flagged by whether the Moon is up here.
    let le = A.SearchLunarEclipse(new Date(now))
    for (let i = 0; i < 3 && le.peak.date.getTime() < now + 730 * DAY; i++) {
        const t = le.peak.date.getTime()
        const up = altitudeOf(A.Body.Moon, o, le.peak.date) > 0
        const kind = le.kind === A.EclipseKind.Total ? "Total" : le.kind === A.EclipseKind.Partial ? "Partial" : "Penumbral"
        events.push({
            id: `le-${t}`,
            kind: "eclipse",
            title: `${kind} lunar eclipse`,
            at: t,
            detail: up
                ? `The Moon is above your horizon at the peak. ${kind === "Penumbral" ? "Only a slight shading, easy to miss." : "Visible to the eye, no equipment needed."}`
                : "The Moon is below your horizon at the peak, so it isn't visible from here.",
            score: up ? (kind === "Total" ? 1 : kind === "Partial" ? 0.7 : 0.3) : 0,
            tag: up ? "Visible here" : "Not visible here",
        })
        le = A.NextLunarEclipse(le.peak)
    }

    // The next solar eclipse that can be seen from this place at all.
    const se = A.SearchLocalSolarEclipse(new Date(now), o)
    {
        const t = se.peak.time.date.getTime()
        const kind = se.kind === A.EclipseKind.Total ? "Total" : se.kind === A.EclipseKind.Annular ? "Annular" : "Partial"
        events.push({
            id: `se-${t}`,
            kind: "eclipse",
            title: `${kind} solar eclipse`,
            at: t,
            detail: `${Math.round(se.obscuration * 100)}% of the Sun covered from here. Never look at it without eclipse glasses.`,
            score: se.obscuration,
            tag: "Visible here",
        })
    }

    // Solstices and equinoxes
    const y = new Date(now).getUTCFullYear()
    for (const yr of [y, y + 1]) {
        const s = A.Seasons(yr)
        const north = p.lat >= 0
        const list: [A.AstroTime, string, string][] = [
            [s.mar_equinox, "March equinox", "Day and night are close to equal everywhere."],
            [s.jun_solstice, "June solstice", north ? "Your longest day of the year." : "Your shortest day of the year."],
            [s.sep_equinox, "September equinox", "Day and night are close to equal everywhere."],
            [s.dec_solstice, "December solstice", north ? "Your shortest day and longest night of the year." : "Your longest day of the year."],
        ]
        for (const [t, title, detail] of list) {
            const ms = t.date.getTime()
            if (ms > now && ms < until) events.push({ id: `season-${ms}`, kind: "season", title, at: ms, detail })
        }
    }

    return events.sort((a, b) => a.at - b.at)
}
