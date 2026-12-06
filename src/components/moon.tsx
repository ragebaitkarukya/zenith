"use client"

import { useId } from "react"

// The Moon's lit shape for a phase angle (0 new, 180 full), as seen from the north.
export default function Moon({ phase, size = 56 }: { phase: number; size?: number }) {
    const r = 50
    const waxing = phase < 180
    const f = Math.cos((phase * Math.PI) / 180) // 1 new, -1 full
    const rx = Math.abs(f) * r
    // Lit limb on the right while waxing, on the left while waning.
    const limb = waxing ? 1 : 0
    // The terminator bulges toward the lit limb for a crescent, away from it for a gibbous moon.
    const term = f > 0 === waxing ? 0 : 1
    const gid = useId()
    const d = `M0 ${-r} A${r} ${r} 0 0 ${limb} 0 ${r} A${rx} ${r} 0 0 ${term} 0 ${-r}Z`
    return (
        <svg width={size} height={size} viewBox="-56 -56 112 112" aria-hidden>
            <defs>
                <radialGradient id={gid} cx="-12" cy="-14" r="70" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#f3efe4" />
                    <stop offset="1" stopColor="#bdb6a6" />
                </radialGradient>
            </defs>
            <circle r={r} fill="#151a22" stroke="rgb(255 255 255 / .08)" />
            <path d={d} fill={`url(#${gid})`} />
        </svg>
    )
}
