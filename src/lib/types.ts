export type Place = {
    id: number
    name: string
    admin1?: string
    country?: string
    countryCode?: string
    lat: number
    lon: number
    h: number
    timezone: string
    population?: number
}

export type Obs = { lat: number; lon: number; h: number }

export type Pass = {
    id: number
    name: string
    start: number
    peak: number
    end: number
    maxEl: number
    startAz: number
    peakAz: number
    endAz: number
    /** Lit by the Sun while the sky at the place is dark enough to see it. */
    visible: boolean
    visStart: number | null
    visEnd: number | null
    /** [azimuth°, elevation°, time ms] samples across the pass. */
    path: [number, number, number][]
}

export type OverheadSat = { id: number; name: string; az: number; el: number; rangeKm: number; altKm: number }

export type WorkerIn =
    | { type: "init"; tles: string }
    | { type: "tick"; t: number; obs?: Obs }
    | { type: "passes"; key: string; obs: Obs; ids: number[]; from: number; to: number; minEl: number }
    | { type: "track"; id: number; t: number }

export type WorkerOut =
    | { type: "ready"; count: number; ids: Int32Array; meta: SatMeta[] }
    | { type: "positions"; t: number; pos: Float32Array; above: Uint8Array; overhead: OverheadSat[]; aboveCount: number }
    | { type: "passes"; key: string; list: Pass[] }
    | { type: "track"; id: number; pts: Float32Array }

export type Neo = { name: string; date: string; distAu: number; speedKms: number; h: number | null; diameterKm: number | null }

/** What the orbital elements say about one object. */
export type SatMeta = { name: string; cospar: string; periodMin: number; inclDeg: number }
