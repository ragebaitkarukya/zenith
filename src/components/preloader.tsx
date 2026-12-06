"use client"

import { useEffect, useRef } from "react"
import gsap from "gsap"
import { useGSAP } from "@gsap/react"

gsap.registerPlugin(useGSAP)

export type LoadStep = { label: string; done: boolean }

// The loader builds the logo. A horizon draws across the screen, the dome of the sky rises over it,
// and a satellite climbs from the horizon to the zenith. How far it has climbed is exactly how much
// of the real work is done. At the top, the screen parts along the horizon onto the Earth.
const R = 180
const ARC = `M${200 - R} 200 A${R} ${R} 0 0 1 ${200 + R} 200`
const CLIMB = `M${200 - R} 200 A${R} ${R} 0 0 1 200 ${200 - R}`

export default function Preloader({ steps, onOpen, onDone }: { steps: LoadStep[]; onOpen: () => void; onDone: () => void }) {
    const root = useRef<HTMLDivElement>(null)
    const dot = useRef<SVGCircleElement>(null)
    const halo = useRef<SVGCircleElement>(null)
    const trail = useRef<SVGPathElement>(null)
    const num = useRef<HTMLSpanElement>(null)
    const shown = useRef({ v: 0 })
    const ready = useRef(false)
    const left = useRef(false)

    const done = steps.filter((s) => s.done).length
    const allDone = done === steps.length
    const current = allDone ? "Ready" : steps.find((s) => !s.done)!.label

    const paint = () => {
        const p = shown.current.v
        const a = Math.PI - p * (Math.PI / 2)
        const x = 200 + R * Math.cos(a)
        const y = 200 - R * Math.sin(a)
        dot.current?.setAttribute("cx", x.toFixed(2))
        dot.current?.setAttribute("cy", y.toFixed(2))
        halo.current?.setAttribute("cx", x.toFixed(2))
        halo.current?.setAttribute("cy", y.toFixed(2))
        if (trail.current) trail.current.style.strokeDashoffset = String(1 - p)
        if (num.current) num.current.textContent = String(Math.round(p * 100)).padStart(3, "0")
    }

    const leave = () => {
        if (left.current || !root.current) return
        left.current = true
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        const q = gsap.utils.selector(root)
        if (reduce) {
            onOpen()
            gsap.to(root.current, { opacity: 0, duration: 0.3, onComplete: onDone })
            return
        }
        gsap.timeline({ onComplete: onDone })
            // The satellite settles at the top and the dome completes: the mark is whole.
            .to(halo.current, { attr: { r: 22 }, opacity: 0, duration: 0.8, ease: "expo.out" }, 0)
            .to(q("[data-arc]"), { strokeOpacity: 0.55, duration: 0.5, ease: "power2.out" }, 0)
            .to(q("[data-meta]"), { opacity: 0, y: 6, duration: 0.35, ease: "power2.in", stagger: 0.04 }, 0.35)
            .to(q("[data-mark]"), { opacity: 0, y: -16, duration: 0.5, ease: "power3.in" }, 0.55)
            .add(onOpen, 0.75)
            // Then the sky above the horizon lifts and the ground below it falls away.
            .to(q("[data-top]"), { yPercent: -100, duration: 1.15, ease: "expo.inOut" }, 0.7)
            .to(q("[data-bottom]"), { yPercent: 100, duration: 1.15, ease: "expo.inOut" }, 0.7)
    }

    useGSAP(
        () => {
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
            const d = (v: number) => (reduce ? 0 : v)
            paint()
            gsap.set("[data-dash]", { strokeDasharray: 1, strokeDashoffset: 1 })
            gsap.timeline({ onComplete: () => (ready.current = true) })
                .from("[data-horizon]", { scaleX: 0, duration: d(1.1), ease: "expo.inOut" })
                .to("[data-dash]", { strokeDashoffset: 0, duration: d(0.9), ease: "power2.inOut" }, "-=0.35")
                .from("[data-sat]", { opacity: 0, scale: 0, transformOrigin: "center", transformBox: "fill-box", duration: d(0.4), ease: "back.out(2)" }, "-=0.3")
                .from("[data-meta]", { opacity: 0, y: 8, duration: d(0.5), ease: "power3.out", stagger: 0.06 }, "-=0.4")
        },
        { scope: root },
    )

    useEffect(() => {
        const target = done / steps.length
        const go = () =>
            gsap.to(shown.current, {
                v: target,
                duration: 0.9,
                ease: "power2.out",
                overwrite: true,
                onUpdate: paint,
                onComplete: () => allDone && leave(),
            })
        // Let the opening drawing finish before the satellite starts to climb.
        if (ready.current) go()
        else {
            const t = setInterval(() => {
                if (!ready.current) return
                clearInterval(t)
                go()
            }, 50)
            return () => clearInterval(t)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [done, allDone, steps.length])

    return (
        <div ref={root} className="fixed inset-0 z-[80] overflow-hidden" role="status" aria-live="polite" aria-label={`Loading Zenith: ${current}`}>
            <div data-top className="absolute inset-x-0 top-0 h-[60%] bg-bg">
                <div data-mark className="absolute bottom-0 left-1/2 w-[min(520px,82vw)] -translate-x-1/2">
                    <svg viewBox="0 -14 400 214" className="block w-full overflow-visible" aria-hidden>
                        <path data-arc data-dash d={ARC} pathLength={1} stroke="var(--color-ink)" strokeOpacity="0.14" strokeWidth="1.2" fill="none" />
                        <path ref={trail} d={CLIMB} pathLength={1} stroke="var(--color-ink)" strokeWidth="1.4" fill="none" strokeDasharray="1" strokeDashoffset="1" />
                        <g data-sat>
                            <circle ref={halo} r="7" fill="none" stroke="var(--color-accent)" strokeWidth="1" />
                            <circle ref={dot} r="7" fill="var(--color-accent)" />
                        </g>
                    </svg>
                </div>
            </div>
            <div data-bottom className="absolute inset-x-0 bottom-0 h-[40%] bg-bg">
                <div data-horizon className="h-px w-full origin-center bg-ink/70" />
                <div className="mx-auto mt-5 flex w-[min(520px,82vw)] items-baseline justify-between gap-6 font-mono text-[12px]">
                    <span data-meta className="text-muted">
                        {current}
                    </span>
                    <span data-meta className="num text-ink">
                        <span ref={num}>000</span>
                        <span className="text-muted">%</span>
                    </span>
                </div>
            </div>
        </div>
    )
}
