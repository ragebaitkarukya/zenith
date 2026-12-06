// What a satellite is, who runs it, and where to read more, worked out from its catalogue name.
import type { OrbitFeed } from "./use-orbits"

export type Family = {
    name: string
    operator: string
    /** The operator's own site, if it has one worth visiting. */
    site?: string
    siteLabel?: string
    /** Wikipedia article title. */
    wiki?: string
    /** Search term for news and NASA images. */
    topic?: string
}

const FAMILIES: [RegExp, Family][] = [
    [/^ISS\b|ZARYA/, { name: "International Space Station", operator: "NASA, Roscosmos, ESA, JAXA and CSA", site: "https://www.nasa.gov/international-space-station/", siteLabel: "nasa.gov", wiki: "International_Space_Station", topic: "ISS" }],
    [/^CSS\b|TIANHE|TIANGONG|WENTIAN|MENGTIAN/, { name: "Tiangong space station", operator: "China Manned Space Agency", site: "https://en.cmse.gov.cn/", siteLabel: "cmse.gov.cn", wiki: "Tiangong_space_station", topic: "Tiangong" }],
    [/^STARLINK/, { name: "Starlink", operator: "SpaceX", site: "https://www.starlink.com", siteLabel: "starlink.com", wiki: "Starlink", topic: "Starlink" }],
    [/^ONEWEB/, { name: "OneWeb", operator: "Eutelsat OneWeb", site: "https://oneweb.net", siteLabel: "oneweb.net", wiki: "OneWeb_satellite_constellation", topic: "OneWeb" }],
    [/^KUIPER/, { name: "Project Kuiper", operator: "Amazon", site: "https://www.aboutamazon.com/what-we-do/devices-services/project-kuiper", siteLabel: "amazon.com", wiki: "Project_Kuiper", topic: "Kuiper" }],
    [/^QIANFAN|^G60/, { name: "Qianfan", operator: "Shanghai Spacecom Satellite Technology", wiki: "Qianfan", topic: "Qianfan" }],
    [/^HST$|HUBBLE/, { name: "Hubble Space Telescope", operator: "NASA and ESA", site: "https://science.nasa.gov/mission/hubble/", siteLabel: "science.nasa.gov", wiki: "Hubble_Space_Telescope", topic: "Hubble" }],
    [/^IRIDIUM/, { name: "Iridium", operator: "Iridium Communications", site: "https://www.iridium.com", siteLabel: "iridium.com", wiki: "Iridium_satellite_constellation", topic: "Iridium" }],
    [/^GLOBALSTAR/, { name: "Globalstar", operator: "Globalstar", site: "https://www.globalstar.com", siteLabel: "globalstar.com", wiki: "Globalstar", topic: "Globalstar" }],
    [/^ORBCOMM/, { name: "Orbcomm", operator: "ORBCOMM", site: "https://www.orbcomm.com", siteLabel: "orbcomm.com", wiki: "Orbcomm", topic: "Orbcomm" }],
    [/^GPS|NAVSTAR/, { name: "GPS", operator: "US Space Force", site: "https://www.gps.gov", siteLabel: "gps.gov", wiki: "Global_Positioning_System", topic: "GPS satellite" }],
    [/^NOAA/, { name: "NOAA weather satellite", operator: "NOAA", site: "https://www.nesdis.noaa.gov", siteLabel: "nesdis.noaa.gov", wiki: "Polar_Operational_Environmental_Satellites", topic: "NOAA satellite" }],
    [/^LANDSAT/, { name: "Landsat", operator: "NASA and USGS", site: "https://landsat.gsfc.nasa.gov", siteLabel: "landsat.gsfc.nasa.gov", wiki: "Landsat_program", topic: "Landsat" }],
    [/^SENTINEL/, { name: "Copernicus Sentinel", operator: "ESA", site: "https://www.esa.int/Applications/Observing_the_Earth/Copernicus", siteLabel: "esa.int", wiki: "Copernicus_Programme", topic: "Sentinel satellite" }],
    [/^TERRA$|^AQUA$|^AURA$/, { name: "NASA Earth Observing System", operator: "NASA", site: "https://eospso.nasa.gov", siteLabel: "eospso.nasa.gov", wiki: "Earth_Observing_System", topic: "Earth observing" }],
    [/^(FLOCK|SKYSAT|PELICAN)/, { name: "Planet", operator: "Planet Labs", site: "https://www.planet.com", siteLabel: "planet.com", wiki: "Planet_Labs", topic: "Planet Labs" }],
    [/^LEMUR/, { name: "Spire", operator: "Spire Global", site: "https://spire.com", siteLabel: "spire.com", wiki: "Spire_Global", topic: "Spire Global" }],
    [/^COSMOS/, { name: "Kosmos", operator: "Russia", wiki: "Kosmos_(satellite)", topic: "Kosmos satellite" }],
    [/^(SL-\d+|CZ-|FALCON|ATLAS|DELTA|ARIANE|PSLV|H-2A).*R\/B|R\/B$/, { name: "Spent rocket stage", operator: "Left in orbit after a launch", wiki: "Multistage_rocket", topic: "rocket stage" }],
    [/\bDEB\b/, { name: "Debris", operator: "Fragment from a break-up or collision", wiki: "Space_debris", topic: "space debris" }],
]

export function familyOf(name: string): Family | null {
    for (const [re, f] of FAMILIES) if (re.test(name)) return f
    return null
}

/** "1998-067A" from "98067A". */
export function launchYear(cospar: string) {
    const yy = Number(cospar.slice(0, 2))
    if (!Number.isFinite(yy)) return null
    return yy < 57 ? 2000 + yy : 1900 + yy
}

export type SatNow = {
    id: number
    index: number
    name: string
    cospar: string
    launched: number | null
    altKm: number
    speedKms: number
    periodMin: number
    inclDeg: number
    lat: number
    lon: number
    above: boolean
    family: Family | null
}

const MU = 398600.4418
const RE = 6371

/** Everything the page shows about one satellite at this instant. */
export function satNow(f: OrbitFeed, id: number): SatNow | null {
    if (!f.ids || !f.next || !f.meta) return null
    const index = f.ids.indexOf(id)
    if (index < 0) return null
    const m = f.meta[index]
    const i = index * 3
    const ex = f.next[i]
    const ez = f.next[i + 1]
    const ey = -f.next[i + 2]
    const r = Math.hypot(ex, ey, ez)
    if (!r) return null
    // Mean motion gives the semi-major axis; vis-viva gives the speed at this radius.
    const a = Math.cbrt(MU * ((m.periodMin * 60) / (2 * Math.PI)) ** 2)
    const rk = r * RE
    const speed = Math.sqrt(Math.max(0, MU * (2 / rk - 1 / a)))
    return {
        id,
        index,
        name: m.name,
        cospar: m.cospar,
        launched: launchYear(m.cospar),
        altKm: rk - RE,
        speedKms: speed,
        periodMin: m.periodMin,
        inclDeg: m.inclDeg,
        lat: (Math.asin(ez / r) * 180) / Math.PI,
        lon: (Math.atan2(ey, ex) * 180) / Math.PI,
        above: !!f.above?.[index],
        family: familyOf(m.name),
    }
}

export type Link = { label: string; href: string; note?: string }

/** Places to look a satellite up, always including the independent trackers. */
export function satLinks(s: { id: number; name: string; family: Family | null }, place?: { lat: number; lon: number } | null): Link[] {
    const out: Link[] = []
    if (s.family?.site) out.push({ label: s.family.siteLabel ?? "Operator", href: s.family.site, note: s.family.operator })
    out.push({ label: "Live track on N2YO", href: `https://www.n2yo.com/satellite/?s=${s.id}` })
    out.push({
        label: "Passes on Heavens-Above",
        href: `https://www.heavens-above.com/PassSummary.aspx?satid=${s.id}${place ? `&lat=${place.lat.toFixed(4)}&lng=${place.lon.toFixed(4)}` : ""}`,
    })
    out.push({ label: "Catalogue entry, CelesTrak", href: `https://celestrak.org/satcat/table-satcat.php?CATNR=${s.id}` })
    const wiki = s.family?.wiki
    if (wiki) out.push({ label: "Wikipedia", href: `https://en.wikipedia.org/wiki/${wiki}` })
    return out
}

/** Wikipedia article title for a satellite: its family, or its own name when it's one of a kind. */
export function wikiTitle(name: string) {
    const f = familyOf(name)
    if (f?.wiki) return f.wiki
    return name
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .replace(/\s+/g, "_")
}
