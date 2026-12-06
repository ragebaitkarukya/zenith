"use client"
// Words made of a few thousand points of light. They gather out of scattered dust as you scroll in,
// breathe a little while they hold, and scatter away from the pointer, then drift back home.
import { useEffect, useRef } from "react"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import gsap from "gsap"

gsap.registerPlugin(ScrollTrigger)

type P = { hx: number; hy: number; sx: number; sy: number; x: number; y: number; vx: number; vy: number; d: number; c: number; s: number }

export default function ParticleText({
    lines,
    narrow,
    accent = [],
    className = "",
}: {
    lines: string[]
    /** Shorter lines for phone widths, so the words stay big. */
    narrow?: string[]
    accent?: string[]
    className?: string
}) {
    const wrap = useRef<HTMLDivElement>(null)
    const cv = useRef<HTMLCanvasElement>(null)
    const key = lines.join("|") + "#" + accent.join("|") + "#" + (narrow ?? lines).join("|")

    useEffect(() => {
        const [wide, accent, slim] = key.split("#").map((v) => v.split("|").filter(Boolean))
        let lines = wide
        const host = wrap.current!
        const canvas = cv.current!
        const ctx = canvas.getContext("2d")!
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        const css = getComputedStyle(document.documentElement)
        const ink = css.getPropertyValue("--color-ink").trim() || "#ecebe7"
        const blue = css.getPropertyValue("--color-accent").trim() || "#3d6dff"
        const family = getComputedStyle(document.body).fontFamily
        let ps: P[] = []
        let w = 0
        let h = 0
        let dpr = 1
        let form = reduce ? 1 : 0
        const mouse = { x: -9999, y: -9999, on: false }

        // Draw the words off screen, then put a particle on every few lit pixels.
        const build = () => {
            dpr = Math.min(2, window.devicePixelRatio || 1)
            w = host.clientWidth
            h = host.clientHeight
            canvas.width = w * dpr
            canvas.height = h * dpr
            canvas.style.width = `${w}px`
            canvas.style.height = `${h}px`
            lines = w < 640 ? slim : wide
            const off = document.createElement("canvas")
            off.width = w
            off.height = h
            const o = off.getContext("2d")!
            const size = Math.min(w / (Math.max(...lines.map((l) => l.length)) * 0.5), h / (lines.length * 1.15), 150)
            o.font = `500 ${size}px ${family}`
            o.textAlign = "center"
            o.textBaseline = "middle"
            o.fillStyle = "#fff"
            ;(o as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${-size * 0.035}px`
            const lh = size * 1.05
            const top = h / 2 - ((lines.length - 1) * lh) / 2
            // Words to colour blue: measure where they sit, by drawing them on a second pass.
            const tint = document.createElement("canvas")
            tint.width = w
            tint.height = h
            const t = tint.getContext("2d")!
            t.font = o.font
            t.textAlign = "left"
            t.textBaseline = "middle"
            ;(t as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${-size * 0.035}px`
            lines.forEach((line, i) => {
                const y = top + i * lh
                o.fillText(line, w / 2, y)
                const start = w / 2 - o.measureText(line).width / 2
                for (const a of accent) {
                    const at = line.indexOf(a)
                    if (at < 0) continue
                    const x = start + o.measureText(line.slice(0, at)).width
                    t.fillStyle = "#fff"
                    t.fillText(a, x, y)
                }
            })
            const img = o.getImageData(0, 0, w, h).data
            const tin = t.getImageData(0, 0, w, h).data
            const step = Math.max(2, Math.round(size / 34))
            ps = []
            for (let y = 0; y < h; y += step)
                for (let x = 0; x < w; x += step) {
                    const k = (y * w + x) * 4 + 3
                    if (img[k] < 128) continue
                    const ang = Math.random() * Math.PI * 2
                    const r = Math.max(w, h) * (0.35 + Math.random() * 0.6)
                    const sx = w / 2 + Math.cos(ang) * r
                    const sy = h / 2 + Math.sin(ang) * r * 0.6
                    ps.push({ hx: x, hy: y, sx, sy, x: sx, y: sy, vx: 0, vy: 0, d: Math.random(), c: tin[k] > 128 ? 1 : 0, s: step * (0.42 + Math.random() * 0.3) })
                }
            if (reduce) for (const p of ps) ((p.x = p.hx), (p.y = p.hy))
        }

        let raf = 0
        let live = false
        let t0 = performance.now()
        const frame = (now: number) => {
            const time = (now - t0) / 1000
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
            ctx.clearRect(0, 0, w, h)
            const R = Math.min(140, w * 0.14)
            for (const p of ps) {
                // Each particle arrives on its own schedule, so the words condense rather than snap.
                const k = Math.min(1, Math.max(0, (form - p.d * 0.45) / 0.55))
                const e = 1 - Math.pow(1 - k, 3)
                const breathe = reduce ? 0 : Math.sin(time * 1.3 + p.d * 12) * 0.6
                const tx = p.sx + (p.hx - p.sx) * e + breathe
                const ty = p.sy + (p.hy - p.sy) * e + Math.cos(time * 1.1 + p.d * 9) * 0.6 * (reduce ? 0 : 1)
                p.vx += (tx - p.x) * 0.075
                p.vy += (ty - p.y) * 0.075
                if (mouse.on && !reduce) {
                    const dx = p.x - mouse.x
                    const dy = p.y - mouse.y
                    const d2 = dx * dx + dy * dy
                    if (d2 < R * R) {
                        const d = Math.sqrt(d2) || 1
                        const f = (1 - d / R) ** 2 * 9
                        // Push out and swirl a little, like dust in a draught.
                        p.vx += (dx / d) * f - (dy / d) * f * 0.35
                        p.vy += (dy / d) * f + (dx / d) * f * 0.35
                    }
                }
                p.vx *= 0.8
                p.vy *= 0.8
                p.x += p.vx
                p.y += p.vy
                const speed = Math.min(1, Math.hypot(p.vx, p.vy) / 6)
                ctx.globalAlpha = 0.25 + 0.75 * e
                ctx.fillStyle = p.c ? blue : speed > 0.35 ? blue : ink
                ctx.fillRect(p.x, p.y, p.s, p.s)
            }
            ctx.globalAlpha = 1
            if (live) raf = requestAnimationFrame(frame)
        }
        const start = () => {
            if (live) return
            live = true
            t0 = performance.now()
            raf = requestAnimationFrame(frame)
        }
        const stop = () => {
            live = false
            cancelAnimationFrame(raf)
        }

        build()
        const io = new IntersectionObserver(([en]) => (en.isIntersecting ? start() : stop()))
        io.observe(host)
        // Scrolling in pulls the dust together; scrolling back up lets it go again.
        const st = ScrollTrigger.create({
            trigger: host,
            start: "top 95%",
            end: "center 55%",
            scrub: true,
            onUpdate: (self) => {
                if (!reduce) form = self.progress
            },
        })
        const move = (e: PointerEvent) => {
            const r = canvas.getBoundingClientRect()
            mouse.x = e.clientX - r.left
            mouse.y = e.clientY - r.top
            mouse.on = mouse.x > -40 && mouse.y > -40 && mouse.x < r.width + 40 && mouse.y < r.height + 40
        }
        // A finger lifting ends its push; a mouse keeps pushing until it leaves the words.
        const up = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") mouse.on = false
        }
        window.addEventListener("pointermove", move, { passive: true })
        window.addEventListener("pointerup", up)
        let rt = 0
        const ro = new ResizeObserver(() => {
            clearTimeout(rt)
            rt = window.setTimeout(build, 120)
        })
        ro.observe(host)
        return () => {
            stop()
            io.disconnect()
            ro.disconnect()
            st.kill()
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", up)
        }
    }, [key])

    return (
        <div ref={wrap} className={`relative ${className}`}>
            <canvas ref={cv} className="absolute inset-0" aria-hidden />
            <p className="sr-only">{lines.join(" ")}</p>
        </div>
    )
}
