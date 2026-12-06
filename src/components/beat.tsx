"use client"
// A pause in the story. The screen holds still while you scroll; one sentence at a time comes up
// from below the line, stays, and gives way to the next, and the camera moves with each one.
import { useRef } from "react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import { useGSAP } from "@gsap/react"
import type { Shot } from "./globe"

gsap.registerPlugin(useGSAP, ScrollTrigger)

export default function Beat({
    id,
    lines,
    shots,
    onStage,
}: {
    id: string
    lines: React.ReactNode[]
    /** One camera shot per line. */
    shots: Shot[]
    onStage: (s: Shot) => void
}) {
    const root = useRef<HTMLElement>(null)
    const at = useRef(-1)
    const stage = useRef(onStage)
    stage.current = onStage

    useGSAP(
        () => {
            const el = root.current!
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
            const items = gsap.utils.toArray<HTMLElement>("[data-line]", el)
            const tick = gsap.utils.toArray<HTMLElement>("[data-tick]", el)
            const n = items.length
            const pick = (p: number) => {
                const i = Math.min(n - 1, Math.floor(p * n * 1.0001))
                if (i === at.current) return
                at.current = i
                stage.current(shots[i] ?? shots[shots.length - 1])
            }
            const st = {
                trigger: el,
                start: "top top",
                end: "bottom bottom",
                scrub: reduce ? true : 0.6,
                onUpdate: (self: ScrollTrigger) => pick(self.progress),
                onToggle: (self: ScrollTrigger) => {
                    if (!self.isActive) return
                    at.current = -1
                    pick(self.progress)
                },
            }
            const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: st })
            // Each sentence gets an equal share of the scroll: in, hold, out (the last one stays).
            items.forEach((line, i) => {
                const words = line.querySelectorAll("[data-w]")
                tl.fromTo(
                    words,
                    { yPercent: reduce ? 0 : 110, opacity: reduce ? 0 : 1 },
                    { yPercent: 0, opacity: 1, duration: 0.35, stagger: 0.03, ease: "power3.out" },
                    i === 0 ? 0 : i + 0.02,
                )
                tl.fromTo(tick[i], { scaleX: 0 }, { scaleX: 1, duration: 1, ease: "none" }, i)
                if (i < n - 1) tl.to(words, { yPercent: reduce ? 0 : -110, opacity: reduce ? 0 : 1, duration: 0.28, stagger: 0.012, ease: "power2.in" }, i + 0.5)
            })
        },
        { scope: root },
    )

    return (
        <section ref={root} id={id} aria-label="Story" className="relative" style={{ height: `${lines.length * 90 + 60}svh` }}>
            <div className="pointer-events-none sticky top-0 grid h-svh place-items-center px-6 sm:px-10">
                <div className="relative grid w-full max-w-[17ch] text-center text-[clamp(34px,5.2vw,76px)] font-medium leading-[1.04] tracking-[-0.035em] text-ink">
                    {lines.map((l, i) => (
                        // All sentences share one spot; each word sits in its own mask.
                        <p key={i} data-line className="col-start-1 row-start-1 self-center text-balance">
                            {split(l)}
                        </p>
                    ))}
                </div>
                <div className="absolute bottom-24 left-1/2 flex -translate-x-1/2 gap-1.5" aria-hidden>
                    {lines.map((_, i) => (
                        <span key={i} className="h-px w-8 overflow-hidden bg-white/15">
                            <span data-tick className="block h-full origin-left bg-ink/80" />
                        </span>
                    ))}
                </div>
            </div>
        </section>
    )
}

/** Wrap every word of a sentence (strings and <em> runs) in a clipping box. */
function split(node: React.ReactNode): React.ReactNode {
    const parts = Array.isArray(node) ? node : [node]
    const out: React.ReactNode[] = []
    parts.forEach((part, pi) => {
        if (typeof part === "string" || typeof part === "number") {
            String(part)
                .split(/(\s+)/)
                .forEach((w, wi) => {
                    if (!w) return
                    if (/^\s+$/.test(w)) out.push(" ")
                    else out.push(word(w, `${pi}-${wi}`))
                })
        } else if (part && typeof part === "object" && "props" in part) {
            const el = part as React.ReactElement<{ children?: React.ReactNode; className?: string }>
            const text = String(el.props.children ?? "")
            text.split(/(\s+)/).forEach((w, wi) => {
                if (!w) return
                if (/^\s+$/.test(w)) out.push(" ")
                else out.push(word(w, `${pi}-e${wi}`, "text-accent"))
            })
        }
    })
    return out
}

function word(w: string, key: string, cls = "") {
    return (
        <span key={key} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
            <span data-w className={`inline-block will-change-transform ${cls}`}>
                {w}
            </span>
        </span>
    )
}
