"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import type { OverheadSat, Pass } from "@/lib/types"
import { fmtTime } from "@/lib/format"

// The sky as seen lying on your back: zenith in the centre, horizon at the rim,
// north at the top and east on the left, like a printed star chart.
const S = 100
const xy = (az: number, el: number): [number, number] => {
    const r = ((90 - Math.max(0, el)) / 90) * S
    const a = (az * Math.PI) / 180
    return [-Math.sin(a) * r, -Math.cos(a) * r]
}

export default function SkyPlot({
    pass,
    dots,
    tz,
    className = "",
}: {
    pass?: Pass | null
    dots?: OverheadSat[]
    tz: string
    className?: string
}) {
    const d = useMemo(() => {
        if (!pass) return ""
        return pass.path.map(([az, el], i) => `${i ? "L" : "M"}${xy(az, el).map((v) => v.toFixed(2)).join(" ")}`).join(" ")
    }, [pass])

    // A marker that flies the pass in four seconds and stops where it sets.
    // With reduced motion it simply sits at the highest point.
    const [k, setK] = useState(0)
    const [still, setStill] = useState(false)
    const shown = useRef<Pass | null | undefined>(null)
    if (shown.current !== pass) {
        // Start a new pass at its rising point on the very first frame.
        shown.current = pass
        if (k !== 0) setK(0)
    }
    const raf = useRef(0)
    useEffect(() => {
        if (!pass) return
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            setStill(true)
            return
        }
        const t0 = performance.now()
        const dur = 4200
        const loop = (t: number) => {
            const p = Math.min(1, (t - t0) / dur)
            setK(p)
            if (p < 1) raf.current = requestAnimationFrame(loop)
        }
        raf.current = requestAnimationFrame(loop)
        return () => cancelAnimationFrame(raf.current)
    }, [pass])

    const marker = useMemo(() => {
        if (!pass || pass.path.length < 2) return null
        if (still) {
            const top = pass.path.reduce((a, b) => (b[1] > a[1] ? b : a))
            return { az: top[0], el: top[1], t: top[2] }
        }
        // The playback position can briefly sit outside 0..1 (or be NaN) when a new pass is swapped in.
        const kk = Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 0
        const f = kk * (pass.path.length - 1)
        const i = Math.max(0, Math.min(Math.floor(f), pass.path.length - 2))
        const u = f - i
        const [a1, e1, t1] = pass.path[i]
        const [a2, e2, t2] = pass.path[i + 1]
        let da = a2 - a1
        if (da > 180) da -= 360
        if (da < -180) da += 360
        return { az: a1 + da * u, el: e1 + (e2 - e1) * u, t: t1 + (t2 - t1) * u }
    }, [pass, k, still])

    const visSeg = useMemo(() => {
        if (!pass?.visible || pass.visStart == null || pass.visEnd == null) return ""
        const pts = pass.path.filter(([, , t]) => t >= pass.visStart! - 1 && t <= pass.visEnd! + 1)
        return pts.map(([az, el], i) => `${i ? "L" : "M"}${xy(az, el).map((v) => v.toFixed(2)).join(" ")}`).join(" ")
    }, [pass])

    const gid = useId()
    return (
        <svg viewBox="-118 -118 236 236" className={className} role="img" aria-label={pass ? `Sky path of ${pass.name}` : "Satellites above you now"}>
            <defs>
                <radialGradient id={gid} cx="0" cy="0" r="100" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#0f141c" />
                    <stop offset="1" stopColor="#080a0e" />
                </radialGradient>
            </defs>
            <circle r={S} fill={`url(#${gid})`} stroke="var(--line-2)" />
            {[30, 60].map((el) => (
                <circle key={el} r={((90 - el) / 90) * S} fill="none" stroke="var(--line)" strokeDasharray="1.5 3" />
            ))}
            <path d={`M0 ${-S}V${S}M${-S} 0H${S}`} stroke="var(--line)" />
            <g fill="var(--color-muted)" fontSize="8" fontFamily="var(--font-mono)" textAnchor="middle" dominantBaseline="middle">
                <text y={-S - 9}>N</text>
                <text y={S + 9}>S</text>
                <text x={-S - 9}>E</text>
                <text x={S + 9}>W</text>
                <text x="3" y={-((90 - 30) / 90) * S - 5} textAnchor="start" fontSize="6.5" opacity=".7">30°</text>
                <text x="3" y={-((90 - 60) / 90) * S - 5} textAnchor="start" fontSize="6.5" opacity=".7">60°</text>
            </g>

            {dots?.map((s) => {
                const [x, y] = xy(s.az, s.el)
                return <circle key={s.id} cx={x} cy={y} r={s.id === 25544 ? 3.2 : 1.6} fill={s.id === 25544 ? "var(--color-accent)" : "rgb(200 210 225 / .75)"} />
            })}

            {pass && (
                <g key={pass.id + ":" + pass.start}>
                    <path d={d} fill="none" stroke="rgb(255 255 255 / .28)" strokeWidth="1.2" strokeLinecap="round" pathLength={1} strokeDasharray="1" style={{ animation: "draw 1.1s var(--ease-out) both" }} />
                    {visSeg && <path d={visSeg} fill="none" stroke="var(--color-accent)" strokeWidth="2.2" strokeLinecap="round" pathLength={1} strokeDasharray="1" style={{ animation: "draw 1.4s .15s var(--ease-out) both" }} />}
                    {(() => {
                        const [sx, sy] = xy(pass.startAz, 0)
                        const [ex, ey] = xy(pass.endAz, 0)
                        return (
                            <g fontSize="7" fontFamily="var(--font-mono)" fill="var(--color-ink-2)">
                                <circle cx={sx} cy={sy} r="2" fill="var(--color-ink-2)" />
                                <circle cx={ex} cy={ey} r="2" fill="none" stroke="var(--color-ink-2)" />
                            </g>
                        )
                    })()}
                    {marker && (
                        <g transform={`translate(${xy(marker.az, marker.el).join(" ")})`}>
                            <circle r="7" fill="var(--color-accent)" opacity=".18" />
                            <circle r="3.2" fill="var(--color-accent)" />
                            <text y="-10" textAnchor="middle" fontSize="7.5" fontFamily="var(--font-mono)" fill="var(--color-ink)">
                                {fmtTime(marker.t, tz)}
                            </text>
                        </g>
                    )}
                </g>
            )}
        </svg>
    )
}
