"use client"

import dynamic from "next/dynamic"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import { SplitText } from "gsap/SplitText"
import { useGSAP } from "@gsap/react"
import Search from "./search"
import SkyPlot from "./sky-plot"
import Moon from "./moon"
import Preloader from "./preloader"
import { Logo } from "./logo"
import Related, { useJSON } from "./related"
import Launches from "./launches"
import Beat from "./beat"
import ParticleText from "./particles"
import { HoverTip, SatCard } from "./sat-ui"
import { familyOf, type Link } from "@/lib/catalog"
import { startSmooth, scrollToTarget } from "@/lib/smooth"
import type { Launch } from "@/app/api/launches/route"
import type { Shot } from "./globe"
import { useOrbits, ISS, simNow, type OrbitFeed } from "@/lib/use-orbits"
import { searchPlaces, placeLabel } from "@/lib/places"
import { compass, moonNow, planetsTonight, showerForecasts, sunTimes, upcomingEvents, type ShowerForecast, type SkyEvent } from "@/lib/sky"
import { compassShort, fmtDate, fmtDay, fmtDuration, fmtRelative, fmtTime, fmtTz, nf, satKind, satName } from "@/lib/format"
import type { Neo, Pass, Place } from "@/lib/types"

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText)

const Globe = dynamic(() => import("./globe"), { ssr: false })

const EASE = [0.23, 1, 0.32, 1] as const
const LD_PER_AU = 389.17
const DAY = 86_400_000

type Align = "left" | "right" | "center"

// Chapters swap sides as you read; the globe always slides to the other side.
const CHAPTERS: { id: string; label: string; shot: Shot; align: Align }[] = [
    { id: "here", label: "Your place", shot: "place", align: "left" },
    { id: "above", label: "Above you", shot: "sky", align: "right" },
    { id: "iss", label: "The ISS", shot: "iss", align: "left" },
    { id: "passes", label: "Passes", shot: "sky", align: "right" },
    { id: "tonight", label: "Tonight", shot: "night", align: "left" },
    { id: "showers", label: "Meteors", shot: "night", align: "right" },
    { id: "launches", label: "Launches", shot: "site", align: "left" },
    { id: "ahead", label: "Months ahead", shot: "wide", align: "right" },
]

export default function App() {
    const [place, setPlace] = useState<Place | null>(null)
    const [pass, setPass] = useState<Pass | null>(null)
    const [shot, setShot] = useState<Shot>("intro")
    const [chapter, setChapter] = useState(0)
    const [align, setAlign] = useState<Align>("left")
    const stage = useCallback((s: Shot, a: Align) => {
        setShot(s)
        setAlign(a)
    }, [])
    const [loaded, setLoaded] = useState(false)
    const [gone, setGone] = useState(false)
    const [fonts, setFonts] = useState(false)
    const [globe, setGlobe] = useState(false)
    const [hover, setHover] = useState<number | null>(null)
    const [focus, setFocus] = useState<number | null>(null)
    const [launchAt, setLaunchAt] = useState(0)
    const orbits = useOrbits(place, pass?.id ?? focus)
    const launches = useJSON<Launch[]>(place ? "/api/launches" : null)
    const now = useNow(15_000)
    const lg = useMedia("(min-width: 1024px)")
    const reduce = useReducedMotion()

    useEffect(() => {
        document.fonts.ready.then(() => setFonts(true))
    }, [])
    useEffect(() => startSmooth(), [])

    // The satellites in the list on screen get a name on the globe and glow.
    const chapterId = CHAPTERS[chapter]?.id
    const spot = useMemo(
        () => (place && (chapterId === "above" || chapterId === "passes") ? orbits.overhead.slice(0, 6).map((s) => ({ id: s.id, label: satName(s.name, s.id) })) : []),
        [place, chapterId, orbits.overhead],
    )
    const spotKey = spot.map((s) => s.id).join(",") + "|" + (hover ?? "")
    const { spotlight } = orbits
    useEffect(() => {
        spotlight([...spot.map((s) => s.id), ...(hover != null ? [hover] : [])])
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [spotKey, spotlight])

    const openSat = useCallback((id: number) => {
        setPass(null)
        setFocus(id)
    }, [])
    const openPass = useCallback((p: Pass | null) => {
        setFocus(null)
        setPass(p)
    }, [])
    const site = shot === "site" && launches?.[launchAt] ? { lat: launches[launchAt].lat, lon: launches[launchAt].lon } : null

    const pick = (p: Place) => {
        setPass(null)
        setPlace(p)
        setFocus(null)
        setShot("place")
        setAlign("left")
        setChapter(0)
        scrollToTarget(0, true)
    }
    const home = () => {
        setPass(null)
        setPlace(null)
        setFocus(null)
        setShot("intro")
        setAlign("left")
        scrollToTarget(0, true)
    }

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return
            setPass(null)
            setFocus(null)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [])

    const steps = [
        { label: "Loading type", done: fonts },
        { label: "Downloading every orbit from CelesTrak", done: orbits.status !== "loading" },
        { label: "Building the globe", done: globe },
    ]
    const onLoaded = useCallback(() => setLoaded(true), [])
    const onGone = useCallback(() => setGone(true), [])
    const onGlobe = useCallback(() => setGlobe(true), [])

    return (
        <div className="relative min-h-svh">
            {!gone && <Preloader steps={steps} onOpen={onLoaded} onDone={onGone} />}

            <div className="fixed inset-0">
                <Globe
                    place={place}
                    feed={orbits.feed}
                    track={orbits.track}
                    shot={shot}
                    shift={lg ? (align === "left" ? 0.17 : align === "right" ? -0.17 : 0) : 0}
                    lift={lg ? 0 : place ? 0.15 : 0.08}
                    site={site}
                    focus={focus}
                    hover={hover}
                    spot={spot}
                    arrive={loaded}
                    onHover={setHover}
                    onPick={openSat}
                    onReady={onGlobe}
                />
            </div>
            {/* Shade behind the text so it reads over the lit side of the globe. */}
            <div
                aria-hidden
                className={`pointer-events-none fixed inset-0 transition-opacity duration-700 ${place ? "opacity-100" : "opacity-60 lg:opacity-0"} ${place && align === "center" ? "bg-[rgb(5_7_10/0.6)]" : "bg-[linear-gradient(to_top,var(--color-bg)_12%,rgb(5_7_10/0.78)_48%,transparent_78%)]"} ${align === "left" || !place ? "lg:bg-[linear-gradient(to_right,var(--color-bg)_8%,rgb(5_7_10/0.72)_34%,transparent_58%)]" : align === "right" ? "lg:bg-[linear-gradient(to_left,var(--color-bg)_8%,rgb(5_7_10/0.72)_34%,transparent_58%)]" : "lg:bg-[rgb(5_7_10/0.55)]"}`}
            />

            <Header place={place} onHome={home} />

            {!place ? (
                <Intro onPick={pick} count={orbits.count} loaded={loaded} />
            ) : (
                <Story
                    key={place.id}
                    place={place}
                    now={now}
                    orbits={orbits}
                    onPick={pick}
                    onHome={() => {
                        home()
                        // Land in the search box, ready to type.
                        setTimeout(() => document.querySelector<HTMLInputElement>("main input")?.focus({ preventScroll: true }), 700)
                    }}
                    onPass={openPass}
                    onSat={openSat}
                    onHoverSat={setHover}
                    selected={pass}
                    launches={launches}
                    launchAt={launchAt}
                    setLaunchAt={setLaunchAt}
                    stage={stage}
                    setChapter={setChapter}
                />
            )}

            {place && <Rail chapter={chapter} />}
            {place && <Progress />}
            <HoverTip feed={orbits.feed} id={focus === hover ? null : hover} />
            <TimeWarp feed={orbits.feed} warp={orbits.warp} setWarp={orbits.setWarp} tz={place?.timezone ?? "UTC"} />

            <AnimatePresence>
                {place && pass && (
                    <motion.aside
                        key="pass-card"
                        initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.16 } }}
                        transition={{ duration: 0.3, ease: EASE }}
                        data-lenis-prevent
                        className={`panel scroll-thin fixed inset-x-3 bottom-3 z-40 max-h-[82svh] overflow-auto rounded-3xl p-5 sm:inset-x-auto sm:right-5 sm:w-[380px] lg:bottom-auto lg:top-[76px] ${align === "right" ? "lg:left-6 lg:right-auto" : "lg:right-24"}`}
                        aria-label={`Pass of ${satName(pass.name, pass.id)}`}
                    >
                        <PassCard pass={pass} place={place} now={now} onClose={() => setPass(null)} />
                    </motion.aside>
                )}
                {focus != null && (
                    <motion.aside
                        key={"sat-" + focus}
                        data-lenis-prevent
                        initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.98, filter: "blur(6px)" }}
                        animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                        exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.98, filter: "blur(6px)", transition: { duration: 0.18 } }}
                        transition={{ type: "spring", bounce: 0, duration: 0.45 }}
                        className={`panel scroll-thin fixed inset-x-3 bottom-3 z-40 max-h-[82svh] origin-right overflow-auto rounded-3xl p-5 sm:inset-x-auto sm:right-5 sm:w-[380px] lg:bottom-auto lg:top-[76px] ${align === "right" ? "lg:left-6 lg:right-auto" : "lg:right-24"}`}
                        aria-label="Satellite details"
                    >
                        <SatCard feed={orbits.feed} id={focus} place={place} passes={orbits.passes} now={now} onPass={openPass} onClose={() => setFocus(null)} />
                    </motion.aside>
                )}
            </AnimatePresence>
        </div>
    )
}

function useNow(every: number) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), every)
        return () => clearInterval(id)
    }, [every])
    return now
}

function useMedia(q: string) {
    const [m, setM] = useState(false)
    useEffect(() => {
        const mq = window.matchMedia(q)
        setM(mq.matches)
        const on = () => setM(mq.matches)
        mq.addEventListener("change", on)
        return () => mq.removeEventListener("change", on)
    }, [q])
    return m
}

// ── Chrome ────────────────────────────────────────────────────────

function Header({ place, onHome }: { place: Place | null; onHome: () => void }) {
    const [solid, setSolid] = useState(false)
    useEffect(() => {
        const on = () => setSolid(window.scrollY > 24)
        on()
        window.addEventListener("scroll", on, { passive: true })
        return () => window.removeEventListener("scroll", on)
    }, [])
    return (
        <header
            className={`pointer-events-none fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b px-5 transition-[background-color,border-color] duration-300 sm:px-6 ${solid ? "border-[var(--line)] bg-bg/85 backdrop-blur-md" : "border-transparent"}`}
        >
            {place ? (
                <button onClick={onHome} className="press pointer-events-auto -m-2 rounded-lg p-2" aria-label="Zenith, back to the start">
                    <Logo />
                </button>
            ) : (
                <span className="pointer-events-auto">
                    <Logo />
                </span>
            )}
            {place && (
                <button
                    onClick={onHome}
                    className="press pointer-events-auto min-h-11 rounded-full border border-[var(--line-2)] bg-black/30 px-4 text-[14px] text-ink-2 backdrop-blur hover:border-white/30 hover:text-ink"
                >
                    Change place
                </button>
            )}
        </header>
    )
}

function Rail({ chapter }: { chapter: number }) {
    const go = (id: string) => scrollToTarget("#" + id)
    return (
        <nav aria-label="Chapters" className="fixed right-6 top-1/2 z-20 hidden -translate-y-1/2 lg:block">
            <ol className="space-y-1">
                {CHAPTERS.map((c, i) => (
                    <li key={c.id}>
                        <button onClick={() => go(c.id)} className="group flex min-h-8 items-center justify-end gap-3" aria-current={i === chapter ? "step" : undefined}>
                            <span className={`text-[12px] transition-[opacity,color] duration-200 ${i === chapter ? "text-ink opacity-100" : "text-muted opacity-0 group-hover:opacity-100"}`}>
                                {c.label}
                            </span>
                            <span
                                className={`block h-px transition-[width,background-color] duration-300 ease-[var(--ease-out)] ${i === chapter ? "w-8 bg-accent" : "w-4 bg-white/25 group-hover:w-6 group-hover:bg-white/50"}`}
                            />
                        </button>
                    </li>
                ))}
            </ol>
        </nav>
    )
}

/** A hairline across the top that fills as you read down the page. */
function Progress() {
    const bar = useRef<HTMLDivElement>(null)
    useGSAP(() => {
        gsap.fromTo(bar.current, { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } })
    })
    return <div ref={bar} aria-hidden className="fixed inset-x-0 top-0 z-40 h-px origin-left bg-ink/50" />
}

const WARPS = [
    [1, "Live"],
    [60, "60×"],
    [600, "600×"],
] as const

function TimeWarp({ feed, warp, setWarp, tz }: { feed: React.RefObject<OrbitFeed>; warp: number; setWarp: (w: number) => void; tz: string }) {
    const clock = useRef<HTMLSpanElement>(null)
    useEffect(() => {
        const fmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: tz })
        let raf = 0
        let last = 0
        const loop = (t: number) => {
            if (t - last > 200 && clock.current && feed.current) {
                last = t
                clock.current.textContent = fmt.format(simNow(feed.current))
            }
            raf = requestAnimationFrame(loop)
        }
        raf = requestAnimationFrame(loop)
        return () => cancelAnimationFrame(raf)
    }, [feed, tz])
    return (
        <div className="panel fixed bottom-4 z-30 flex items-center gap-2 rounded-full py-1 pl-4 pr-1 max-lg:left-1/2 max-lg:-translate-x-1/2 lg:right-6">
            <span ref={clock} className="num w-[112px] font-mono text-[12px] text-ink-2" aria-hidden>
                --
            </span>
            <div role="radiogroup" aria-label="Clock speed" className="flex">
                {WARPS.map(([w, label]) => (
                    <button
                        key={w}
                        role="radio"
                        aria-checked={warp === w}
                        onClick={() => setWarp(w)}
                        className={`press num flex min-h-9 items-center rounded-full px-3 font-mono text-[12px] ${warp === w ? "bg-white/[0.1] text-ink" : "text-muted hover:text-ink-2"}`}
                    >
                        {w === 1 && <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${warp === 1 ? "bg-accent" : "bg-white/30"}`} />}
                        {label}
                    </button>
                ))}
            </div>
        </div>
    )
}

// ── Before a place is chosen ──────────────────────────────────────

const QUICK = ["Udaipur", "Reykjavík", "Santiago", "Tokyo"]

function Intro({ onPick, count, loaded }: { onPick: (p: Place) => void; count: number; loaded: boolean }) {
    const root = useRef<HTMLElement>(null)
    const [busy, setBusy] = useState<string | null>(null)
    const [failed, setFailed] = useState(false)
    useGSAP(
        () => {
            if (!loaded || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
            gsap.from("[data-enter]", { y: 28, opacity: 0, duration: 1.1, ease: "power3.out", stagger: 0.07, clearProps: "transform,opacity" })
        },
        { scope: root, dependencies: [loaded] },
    )
    const quick = async (name: string) => {
        setBusy(name)
        setFailed(false)
        try {
            const [p] = await searchPlaces(name)
            if (p) onPick(p)
        } catch {
            setFailed(true)
        } finally {
            setBusy(null)
        }
    }
    return (
        <main ref={root} className="pointer-events-none relative z-10 flex min-h-svh items-end px-6 pb-32 pt-[46svh] sm:px-10 lg:items-center lg:px-14 lg:pb-0 lg:pt-0">
            <div className="pointer-events-auto w-full max-w-[560px]">
                <p data-enter className="num mb-5 font-mono text-[12px] text-muted lg:mb-6">
                    {count ? `${nf.format(count)} objects in orbit, moving live` : "Live orbits from CelesTrak"}
                </p>
                <h1 data-enter className="text-[clamp(40px,5.6vw,76px)] font-medium leading-[0.98] tracking-[-0.04em] text-ink">
                    What’s crossing
                    <br />
                    your sky tonight
                </h1>
                <p data-enter className="mt-5 max-w-[44ch] text-[16px] leading-[1.6] text-ink-2 lg:mt-7 lg:text-[17px]">
                    Type your town. You’ll see every satellite above it right now, when the ISS next goes over, and the meteor showers, eclipses and asteroid flybys
                    you can catch from there.
                </p>
                <div data-enter className="mt-7 lg:mt-9">
                    <Search onPick={onPick} />
                </div>
                <div data-enter className="mt-3 flex flex-wrap items-center gap-x-1 text-[14px] text-muted">
                    <span className="mr-2">Try</span>
                    {QUICK.map((q) => (
                        <button
                            key={q}
                            onClick={() => quick(q)}
                            disabled={!!busy}
                            className="press min-h-11 rounded-full px-3 text-ink-2 underline decoration-white/20 underline-offset-4 hover:text-ink hover:decoration-white/60 disabled:opacity-50"
                        >
                            {busy === q ? "Finding…" : q}
                        </button>
                    ))}
                </div>
                {failed && (
                    <p className="mt-2 text-[14px] text-muted" role="status">
                        Place search isn’t answering. Try again in a moment.
                    </p>
                )}
            </div>
        </main>
    )
}

// ── The story for one place ───────────────────────────────────────

type Orbits = ReturnType<typeof useOrbits>

function Story({
    place,
    now,
    orbits,
    onPick,
    onHome,
    onPass,
    onSat,
    onHoverSat,
    selected,
    stage,
    setChapter,
    launches,
    launchAt,
    setLaunchAt,
}: {
    place: Place
    now: number
    orbits: Orbits
    onPick: (p: Place) => void
    onHome: () => void
    onPass: (p: Pass | null) => void
    onSat: (id: number) => void
    onHoverSat: (id: number | null) => void
    selected: Pass | null
    stage: (s: Shot, a: Align) => void
    setChapter: (i: number) => void
    launches: Launch[] | null
    launchAt: number
    setLaunchAt: (i: number) => void
}) {
    const root = useRef<HTMLElement>(null)
    const tz = place.timezone
    const bucket = Math.floor(now / 300_000)
    const hour = Math.floor(now / 3_600_000)
    /* eslint-disable react-hooks/exhaustive-deps */
    const sun = useMemo(() => sunTimes(place, now), [place, bucket])
    const moon = useMemo(() => moonNow(place, now), [place, bucket])
    const planets = useMemo(() => planetsTonight(place, now), [place, bucket])
    const showers = useMemo(() => showerForecasts(place, now), [place, hour])
    const events = useMemo(() => upcomingEvents(place, now), [place, hour])
    /* eslint-enable react-hooks/exhaustive-deps */
    const neos = useNeos()
    // The kind of satellite most common overhead right now (usually Starlink) gets its own reading list.
    const lead = useMemo(() => {
        const n = new Map<string, number>()
        for (const o of orbits.overhead) {
            const f = familyOf(o.name)
            if (f?.topic && f.name !== "Debris" && f.name !== "Spent rocket stage") n.set(f.name, (n.get(f.name) ?? 0) + 1)
        }
        const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0]
        return top ? orbits.overhead.map((o) => familyOf(o.name)).find((f) => f?.name === top[0]) ?? null : null
    }, [orbits.overhead])
    const beat = useCallback((s: Shot) => stage(s, "center"), [stage])
    const about = Math.max(10, Math.round(orbits.aboveCount / 10) * 10)
    const ll = `lat=${place.lat.toFixed(4)}&lng=${place.lon.toFixed(4)}`

    // Each chapter moves the camera when it reaches the middle of the screen; its lines rise in once.
    useGSAP(
        () => {
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
            gsap.utils.toArray<HTMLElement>("[data-chapter]").forEach((el, i) => {
                ScrollTrigger.create({
                    trigger: el,
                    start: "top 55%",
                    end: "bottom 55%",
                    onToggle: (self) => {
                        if (!self.isActive) return
                        stage(CHAPTERS[i].shot, CHAPTERS[i].align)
                        setChapter(i)
                    },
                })
                if (reduce) return
                // The opening chapter is on screen at once, so it plays in. Every later chapter
                // is built by the scroll itself: each line rises as far as you've scrolled to it.
                const first = i === 0
                el.querySelectorAll<HTMLElement>("[data-rise]").forEach((item, k) => {
                    if (first)
                        gsap.from(item, { y: 32, opacity: 0, duration: 1, ease: "power3.out", delay: 0.15 + k * 0.07, clearProps: "transform,opacity" })
                    else
                        gsap.fromTo(
                            item,
                            { y: 56, opacity: 0 },
                            { y: 0, opacity: 1, ease: "none", scrollTrigger: { trigger: item, start: "top 98%", end: "top 72%", scrub: 0.6 } },
                        )
                })
                // Headlines: word by word from behind a mask, in step with the scroll.
                el.querySelectorAll<HTMLElement>("[data-split]").forEach((h) => {
                    SplitText.create(h, {
                        type: "lines,words",
                        mask: "lines",
                        autoSplit: true,
                        onSplit: (self) =>
                            first
                                ? gsap.from(self.words, { yPercent: 110, duration: 1.2, ease: "expo.out", stagger: 0.06, delay: 0.1 })
                                : gsap.fromTo(
                                      self.words,
                                      { yPercent: 110, rotate: 4 },
                                      {
                                          yPercent: 0,
                                          rotate: 0,
                                          ease: "none",
                                          stagger: 0.12,
                                          scrollTrigger: { trigger: h, start: "top 96%", end: "top 62%", scrub: 0.6 },
                                      },
                                  ),
                    })
                })
                // Paragraphs brighten word by word as you scroll down through them.
                el.querySelectorAll<HTMLElement>("[data-read]").forEach((p) => {
                    SplitText.create(p, {
                        type: "words",
                        wordsClass: "word",
                        autoSplit: true,
                        onSplit: (self) =>
                            gsap.fromTo(
                                self.words,
                                { opacity: 0.2 },
                                { opacity: 1, ease: "none", stagger: 0.1, scrollTrigger: { trigger: p, start: "top 88%", end: "top 48%", scrub: 0.4 } },
                            ),
                    })
                })
                const line = el.querySelector("[data-line]")
                if (line) gsap.fromTo(line, { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: line, start: "top 95%", end: "top 65%", scrub: 0.6 } })
                // Leaving a chapter, its words drift up and dim, tied to the scroll.
                const inner = el.firstElementChild
                if (inner && i < CHAPTERS.length - 1)
                    gsap.to(inner, { y: -48, opacity: 0.15, ease: "none", scrollTrigger: { trigger: el, start: "bottom 40%", end: "bottom top", scrub: true } })
            })
        },
        { scope: root, dependencies: [place.id] },
    )

    // News, pictures and launches arrive after the triggers are measured; re-measure when the page grows.
    useEffect(() => {
        const el = root.current
        if (!el) return
        let t = 0
        const ro = new ResizeObserver(() => {
            clearTimeout(t)
            t = window.setTimeout(() => ScrollTrigger.refresh(), 150)
        })
        ro.observe(el)
        return () => {
            ro.disconnect()
            clearTimeout(t)
        }
    }, [])

    const local = new Intl.DateTimeFormat("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(now)
    const skyState =
        sun.sunAlt > -0.8 ? "Daylight" : sun.sunAlt > -6 ? "Civil twilight" : sun.sunAlt > -12 ? "Nautical twilight" : sun.sunAlt > -18 ? "Astronomical twilight" : "Dark sky"
    const t = (v: number | null) => (v ? fmtTime(v, tz) : "—")
    const region = placeLabel(place).split(", ").slice(1).join(", ")

    return (
        <main ref={root} className="relative z-10">
            <Chapter id="here">
                <p data-rise className="num font-mono text-[12px] text-muted">
                    {place.lat.toFixed(2)}°, {place.lon.toFixed(2)}° · {Math.round(place.h)} m · {fmtTz(now, tz)}
                </p>
                <h1 data-split className="mt-4 break-words text-[clamp(52px,8vw,124px)] font-medium leading-[0.9] tracking-[-0.045em]">
                    {place.name}
                </h1>
                {region && (
                    <p data-rise className="mt-3 text-[18px] text-ink-2">
                        {region}
                    </p>
                )}
                <p data-rise className="mt-8 text-[17px] text-ink-2">
                    It’s <span className="text-ink">{local}</span> there. <span className="text-ink">{skyState}.</span>
                </p>
                <dl data-rise className="num mt-6 grid max-w-[420px] grid-cols-3 gap-px overflow-hidden rounded-2xl border border-[var(--line)] font-mono">
                    {(
                        [
                            ["Sunset", t(sun.sunset)],
                            ["Fully dark", t(sun.dusk)],
                            ["Sunrise", t(sun.sunrise)],
                        ] as const
                    ).map(([k, v]) => (
                        <div key={k} className="bg-white/[0.03] px-4 py-3">
                            <dt className="font-sans text-[12px] text-muted">{k}</dt>
                            <dd className="mt-1 text-[18px] text-ink">{v}</dd>
                        </div>
                    ))}
                </dl>
                <Related
                    title={`Around ${place.name}`}
                    wiki={place.name}
                    links={[
                        { label: "Tonight’s cloud, Clear Outside", href: `https://clearoutside.com/forecast/${place.lat.toFixed(2)}/${place.lon.toFixed(2)}` },
                        { label: "Light pollution map", href: `https://www.lightpollutionmap.info/#zoom=9.00&lat=${place.lat.toFixed(4)}&lon=${place.lon.toFixed(4)}` },
                        { label: "Cloud radar, Windy", href: `https://www.windy.com/-Clouds-clouds?clouds,${place.lat.toFixed(3)},${place.lon.toFixed(3)},8` },
                    ]}
                />
                <ScrollCue />
            </Chapter>

            <Beat
                id="zenith"
                onStage={beat}
                shots={["up", "up", "sky"]}
                lines={[
                    `Look straight up from ${place.name}.`,
                    ["That point is your ", <em key="z">zenith</em>, "."],
                    `Right now, about ${nf.format(about)} machines are crossing the sky around it.`,
                ]}
            />

            <Chapter id="above">
                <Eyebrow>Right now{orbits.warp !== 1 ? `, at ${orbits.warp}× speed` : ""}</Eyebrow>
                <Count value={orbits.aboveCount} className="mt-3 block text-[clamp(72px,10vw,148px)] font-medium leading-[0.85] tracking-[-0.05em]" />
                <h2 data-split className="mt-3 text-[clamp(24px,2.4vw,32px)] font-medium tracking-[-0.02em]">
                    objects above your horizon
                </h2>
                <p data-read className="mt-3 max-w-[42ch] text-[16px] leading-[1.6] text-ink-2">
                    Out of {nf.format(orbits.count)} tracked. The highest six are named on the globe. Point at any dot to see what it is; click it for the full story.
                </p>
                <div data-rise className="mt-7 flex flex-col gap-6 sm:flex-row sm:items-center">
                    <SkyPlot dots={orbits.overhead} tz={tz} className="h-[220px] w-[220px] shrink-0" />
                    <ul className="min-w-0 flex-1" onMouseLeave={() => onHoverSat(null)}>
                        {orbits.overhead.slice(0, 6).map((s) => (
                            <li key={s.id}>
                                <button
                                    onClick={() => onSat(s.id)}
                                    onMouseEnter={() => onHoverSat(s.id)}
                                    onFocus={() => onHoverSat(s.id)}
                                    onBlur={() => onHoverSat(null)}
                                    className="press-row row-hover group -mx-2 flex min-h-10 w-[calc(100%+16px)] items-center justify-between gap-3 rounded-xl px-2 text-left text-[14px]"
                                >
                                    <span className="min-w-0 truncate">
                                        <span className={s.id === ISS ? "text-accent" : "text-ink"}>{satName(s.name, s.id)}</span>
                                        <span className="ml-2 text-muted">{satKind(s.name)}</span>
                                    </span>
                                    <span className="num flex shrink-0 items-center gap-2 font-mono text-[12px] text-ink-2">
                                        {Math.round(s.el)}° {compassShort(s.az)}
                                        <span aria-hidden className="text-muted opacity-0 transition-opacity group-hover:opacity-100">
                                            →
                                        </span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
                {lead && (
                    <Related
                        title={`Most of what’s up there: ${lead.name}`}
                        wiki={lead.wiki}
                        news={lead.topic}
                        images={lead.topic === "Starlink" ? null : lead.topic}
                        links={[
                            ...(lead.site ? [{ label: lead.siteLabel ?? lead.name, href: lead.site }] : []),
                            { label: "Every Starlink, live", href: "https://satellitemap.space" },
                            { label: "Catalogue, CelesTrak", href: "https://celestrak.org/NORAD/elements/" },
                        ]}
                    />
                )}
            </Chapter>

            <Beat
                id="crew"
                onStage={beat}
                shots={["sky", "iss", "iss"]}
                lines={[
                    "Almost all of them are machines, with no one on board.",
                    ["One has had people living on it since ", <em key="d">2 November 2000</em>, "."],
                    "Some nights it flies right over you.",
                ]}
            />

            <Chapter id="iss">
                <IssChapter orbits={orbits} now={now} tz={tz} onPass={onPass} onSat={onSat} />
                <Related
                    title="From the station"
                    news="space station"
                    images="International Space Station crew"
                    imageCount={2}
                    newsCount={2}
                    links={[
                        { label: "Spot the Station, NASA", href: "https://spotthestation.nasa.gov" },
                        { label: "ISS mission page", href: "https://www.nasa.gov/international-space-station/" },
                        { label: "Live track, N2YO", href: "https://www.n2yo.com/satellite/?s=25544" },
                    ]}
                />
            </Chapter>

            <Chapter id="passes">
                <Passes passes={orbits.passes} now={now} tz={tz} onPass={onPass} selected={selected} />
                <Related
                    title="Plan a night of satellite spotting"
                    links={[
                        { label: "Bright satellites tonight, Heavens-Above", href: `https://www.heavens-above.com/AllSats.aspx?${ll}` },
                        { label: "Starlink trains, Heavens-Above", href: `https://www.heavens-above.com/StarlinkLaunchPoints.aspx?${ll}` },
                        { label: "Pass predictions, N2YO", href: "https://www.n2yo.com/passes/" },
                    ]}
                />
            </Chapter>

            <Beat id="dusk" onStage={beat} shots={["night", "night"]} lines={["Then the Sun goes down,", "and the sky shows you what was there all along."]} />

            <Chapter id="tonight">
                <Eyebrow>Tonight from {place.name}</Eyebrow>
                <div data-rise className="mt-5 flex items-center gap-6">
                    <Moon phase={moon.phase} size={112} />
                    <div>
                        <h2 className="text-[clamp(28px,3vw,40px)] font-medium leading-tight tracking-[-0.025em]">{moon.name}</h2>
                        <p className="num mt-1 text-[16px] text-ink-2">
                            {Math.round(moon.illum * 100)}% lit · rises {t(moon.rise)} · sets {t(moon.set)}
                        </p>
                    </div>
                </div>
                {planets.length > 0 ? (
                    <ul data-rise className="mt-8 grid max-w-[520px] grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[var(--line)] sm:grid-cols-3">
                        {planets.map((p) => (
                            <li key={p.name} className="bg-white/[0.03] px-4 py-3.5">
                                <div className="text-[16px] text-ink">{p.name}</div>
                                <div className="num mt-1 font-mono text-[12px] leading-5 text-muted">
                                    {fmtTime(p.bestAt, tz)} · {compassShort(p.az)}
                                    <br />
                                    {Math.round(p.alt)}° up · mag {p.mag.toFixed(1)}
                                </div>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p data-rise className="mt-8 text-[16px] text-ink-2">
                        No bright planets climb far above your horizon tonight.
                    </p>
                )}
                <p data-read className="mt-5 max-w-[46ch] text-[14px] leading-[1.6] text-ink-2">
                    Times are when each planet stands highest while the sky is dark. Lower magnitude means brighter; Venus at −4 outshines every star.
                </p>
                <Related
                    title="The Moon and planets"
                    wiki={moon.illum > 0.97 ? "Full_moon" : "Lunar_phase"}
                    images="full moon"
                    imageCount={2}
                    links={[
                        { label: "What’s Up this month, NASA", href: "https://science.nasa.gov/skywatching/whats-up/" },
                        { label: "Moon, NASA", href: "https://science.nasa.gov/moon/" },
                        { label: "Sky map, Stellarium Web", href: "https://stellarium-web.org" },
                    ]}
                />
            </Chapter>

            <Chapter id="showers">
                <ShowersChapter showers={showers} tz={tz} now={now} />
                {showers[0] && (
                    <Related
                        title={`About the ${showers[0].name}`}
                        wiki={showers[0].name}
                        images="meteor shower"
                        news={showers[0].name}
                        imageCount={2}
                        newsCount={2}
                        links={[
                            { label: "Shower calendar, IMO", href: "https://www.imo.net/resources/calendar/" },
                            { label: "Meteors, NASA", href: "https://science.nasa.gov/solar-system/meteors-meteorites/" },
                            { label: "Shower calendar, AMS", href: "https://www.amsmeteors.org/meteor-showers/meteor-shower-calendar/" },
                        ]}
                    />
                )}
            </Chapter>

            <Beat id="liftoff" onStage={beat} shots={["wide", "site"]} lines={["Every week, more go up.", "This is where the next ones leave from."]} />

            <Chapter id="launches">
                <Launches list={launches} tz={tz} active={launchAt} onActive={setLaunchAt} />
                <Related
                    title="Launch news"
                    news="launch"
                    links={[
                        { label: "Every launch, Next Spaceflight", href: "https://nextspaceflight.com/launches/" },
                        { label: "Schedule, The Space Devs", href: "https://thespacedevs.com" },
                    ]}
                />
            </Chapter>

            <Chapter id="ahead">
                <Ahead showers={showers} events={events} neos={neos} now={now} tz={tz} />
                <Related
                    title="Eclipses and asteroids"
                    news="asteroid"
                    newsCount={2}
                    images="solar eclipse"
                    imageCount={1}
                    links={[
                        { label: "Close approaches, NASA CNEOS", href: "https://cneos.jpl.nasa.gov/ca/" },
                        { label: "Eclipses, NASA", href: "https://science.nasa.gov/eclipses/" },
                        { label: "Eclipses by town, timeanddate", href: "https://www.timeanddate.com/eclipse/" },
                    ]}
                />
                <div data-rise className="mt-16 max-w-[460px]">
                    <h2 className="text-[clamp(26px,2.6vw,34px)] font-medium tracking-[-0.02em]">Look up from somewhere else</h2>
                    <div className="mt-5">
                        <Search onPick={onPick} />
                    </div>
                    <p className="mt-8 text-[12px] leading-5 text-muted">
                        Orbits from CelesTrak, refreshed every two hours and worked out in your browser with SGP4, good to a few kilometres. Asteroids from NASA JPL. Places
                        from GeoNames via Open-Meteo. Shower dates from the IAU.
                    </p>
                </div>
            </Chapter>

            <Beat id="end" onStage={beat} shots={["wide", "wide"]} lines={["Wherever you are,", "it’s the same sky."]} />

            <section id="finale" aria-label="The end" className="relative flex min-h-svh flex-col items-center justify-center px-4 pb-28 pt-16">
                <ParticleText lines={["Go outside tonight", "and look up."]} narrow={["Go outside", "tonight and", "look up."]} accent={["look up."]} className="h-[min(52svh,520px)] w-full max-w-[1200px]" />
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    <button
                        onClick={() => scrollToTarget(0)}
                        className="press inline-flex min-h-12 items-center gap-2 rounded-full border border-[var(--line-2)] px-5 text-[15px] text-ink hover:border-white/40"
                    >
                        <span aria-hidden>↑</span> Back to {place.name}
                    </button>
                    <button onClick={onHome} className="press inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-5 text-[15px] font-medium text-accent-ink hover:brightness-110">
                        Look up from a new place <span aria-hidden>→</span>
                    </button>
                </div>
                <p className="num mt-8 font-mono text-[11px] text-muted">
                    Run your pointer or finger through the words.
                </p>
            </section>
        </main>
    )
}

function Chapter({ id, children }: { id: string; children: React.ReactNode }) {
    const i = CHAPTERS.findIndex((c) => c.id === id)
    const nn = String(i + 1).padStart(2, "0")
    const right = CHAPTERS[i]?.align === "right"
    return (
        <section
            id={id}
            data-chapter
            className={`pointer-events-none flex min-h-svh items-end px-6 pb-32 pt-[38svh] sm:px-10 lg:items-center lg:py-24 ${right ? "lg:justify-end lg:pl-14 lg:pr-44" : "lg:px-14"}`}
        >
            <div className="pointer-events-auto relative w-full max-w-[560px]">
                <p data-rise className="num mb-6 flex items-center gap-3 font-mono text-[11px] text-muted">
                    <span className="text-ink-2">{nn}</span>
                    <span data-line className="h-px w-10 origin-left bg-white/25" />
                    <span>
                        {CHAPTERS[i]?.label} <span className="text-white/25">/ {String(CHAPTERS.length).padStart(2, "0")}</span>
                    </span>
                </p>
                {children}
            </div>
        </section>
    )
}

function Eyebrow({ children }: { children: React.ReactNode }) {
    return (
        <p data-rise className="font-mono text-[12px] text-accent">
            {children}
        </p>
    )
}

function ScrollCue() {
    return (
        <div data-rise className="mt-14 flex items-center gap-3 text-[13px] text-muted">
            <span className="relative block h-10 w-px overflow-hidden bg-white/10">
                <span className="absolute inset-x-0 top-0 h-4 animate-[cue_2.4s_var(--ease-out)_infinite] bg-ink-2" />
            </span>
            Scroll for what’s overhead
        </div>
    )
}

/** A number that rolls to its new value. */
function Count({ value, className }: { value: number; className?: string }) {
    const el = useRef<HTMLSpanElement>(null)
    const cur = useRef({ v: 0 })
    useEffect(() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        const tw = gsap.to(cur.current, {
            v: value,
            duration: reduce ? 0 : 1.4,
            ease: "power3.out",
            onUpdate: () => {
                if (el.current) el.current.textContent = nf.format(Math.round(cur.current.v))
            },
        })
        return () => {
            tw.kill()
        }
    }, [value])
    return (
        <span data-rise ref={el} className={`num ${className ?? ""}`}>
            0
        </span>
    )
}

// ── The ISS ───────────────────────────────────────────────────────

/** Where the station is over the Earth, read from the live feed (scene axes are ECF x, z, −y). */
function useIssNow(feed: React.RefObject<OrbitFeed>) {
    const [v, setV] = useState<{ lat: number; lon: number; alt: number } | null>(null)
    useEffect(() => {
        const read = () => {
            const f = feed.current
            if (!f?.next || f.issIndex < 0) return
            const i = f.issIndex * 3
            const ex = f.next[i]
            const ez = f.next[i + 1]
            const ey = -f.next[i + 2]
            const r = Math.hypot(ex, ey, ez)
            if (!r) return
            setV({ lat: (Math.asin(ez / r) * 180) / Math.PI, lon: (Math.atan2(ey, ex) * 180) / Math.PI, alt: (r - 1) * 6371 })
        }
        read()
        const id = setInterval(read, 1000)
        return () => clearInterval(id)
    }, [feed])
    return v
}

function countdown(ms: number) {
    const s = Math.max(0, Math.floor(ms / 1000))
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const pad = (n: number) => String(n).padStart(2, "0")
    return h ? `${h}h ${pad(m)}m ${pad(s % 60)}s` : `${m}:${pad(s % 60)}`
}

/** Where a satellite is while you can actually see it: first sighting, highest point, last sighting. */
function seen(p: Pass) {
    const at = p.visStart ?? p.start
    const until = p.visEnd ?? p.end
    const inside = p.path.filter(([, , t]) => t >= at && t <= until)
    const pts = inside.length ? inside : p.path
    const top = pts.reduce((m, q) => (q[1] > m[1] ? q : m), pts[0])
    return { at, until, from: pts[0], top, to: pts[pts.length - 1] }
}

function IssChapter({ orbits, now, tz, onPass, onSat }: { orbits: Orbits; now: number; tz: string; onPass: (p: Pass) => void; onSat: (id: number) => void }) {
    const iss = useIssNow(orbits.feed)
    const tick = useNow(1000)
    const list = orbits.passes?.filter((p) => p.id === ISS && p.end > now) ?? []
    const nextVisible = list.find((p) => p.visible)
    const issSeen = nextVisible ? seen(nextVisible) : null
    const next = list[0]
    const deg = (v: number, a: string, b: string) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? a : b}`
    return (
        <>
            <Eyebrow>The International Space Station</Eyebrow>
            <h2 data-split className="mt-4 text-[clamp(34px,4.2vw,56px)] font-medium leading-[1.02] tracking-[-0.035em]">
                Crewed since 2000, once round the planet every 92 minutes
            </h2>
            {iss && (
                <button data-rise onClick={() => onSat(ISS)} className="press num mt-5 block text-left font-mono text-[14px] leading-6 text-ink-2 hover:text-ink">
                    Over {deg(iss.lat, "N", "S")}, {deg(iss.lon, "E", "W")}
                    <br />
                    {Math.round(iss.alt)} km up · 7.66 km/s <span className="text-ice">· details</span>
                </button>
            )}
            {!orbits.issKnown ? (
                <p data-rise className="mt-8 text-[16px] text-ink-2">
                    The station’s orbit data didn’t load, so its passes can’t be worked out right now.
                </p>
            ) : !orbits.passes ? (
                <div data-rise className="mt-8">
                    <Skeleton lines={2} />
                </div>
            ) : nextVisible ? (
                <button onClick={() => onPass(nextVisible)} data-rise className="press group mt-9 block text-left">
                    <span className="block text-[13px] text-muted">Next time you can see it</span>
                    <span className="num mt-1 block text-[clamp(44px,5.4vw,72px)] font-medium leading-none tracking-[-0.04em] text-accent">
                        {issSeen && issSeen.at > tick ? countdown(issSeen.at - tick) : "now"}
                    </span>
                    <span className="mt-3 block text-[15px] text-ink-2">
                        {fmtDay(issSeen!.at, tz)} at {fmtTime(issSeen!.at, tz)}, from the {compass(issSeen!.from[0])}, up to {Math.round(issSeen!.top[1])}°
                    </span>
                    <span className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--line-2)] px-4 text-[14px] text-ink group-hover:border-white/40">
                        Where to look
                        <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5">
                            →
                        </span>
                    </span>
                </button>
            ) : (
                <p data-rise className="mt-8 max-w-[46ch] text-[16px] leading-[1.6] text-ink-2">
                    {next
                        ? `It goes over at ${fmtTime(next.start, tz)} on ${fmtDay(next.start, tz)}, but never while it’s sunlit and your sky is dark, so you won’t see it in the next two days.`
                        : "No passes higher than 10° here in the next two days. The station’s orbit doesn’t reach far beyond 52° north or south."}
                </p>
            )}
        </>
    )
}

// ── Passes ────────────────────────────────────────────────────────

function Passes({ passes, now, tz, onPass, selected }: { passes: Pass[] | null; now: number; tz: string; onPass: (p: Pass) => void; selected: Pass | null }) {
    const [mode, setMode] = useState<"visible" | "all">("visible")
    const [more, setMore] = useState(false)
    const future = (passes ?? []).filter((p) => p.end > now)
    const past = (passes ?? []).filter((p) => p.end <= now).reverse()
    const visibleCount = future.filter((p) => p.visible).length
    const pool = mode === "visible" ? future.filter((p) => p.visible) : future
    const list = pool.slice(0, more ? 60 : 7)

    return (
        <>
            <Eyebrow>The next two days</Eyebrow>
            <h2 data-rise className="mt-4 text-[clamp(34px,4.2vw,56px)] font-medium leading-[1.02] tracking-[-0.035em]">
                {passes ? `${nf.format(visibleCount)} passes you could see` : "Working out passes…"}
            </h2>
            <div data-rise role="tablist" aria-label="Which passes to show" className="mt-6 inline-flex rounded-full border border-[var(--line)] p-0.5 text-[13px]">
                {(
                    [
                        ["visible", "You can see"],
                        ["all", passes ? `All ${nf.format(future.length)}` : "All"],
                    ] as const
                ).map(([k, label]) => (
                    <button
                        key={k}
                        role="tab"
                        aria-selected={mode === k}
                        onClick={() => {
                            setMode(k)
                            setMore(false)
                        }}
                        className={`press min-h-9 rounded-full px-3.5 ${mode === k ? "bg-white/[0.09] text-ink" : "text-muted hover:text-ink-2"}`}
                    >
                        {label}
                    </button>
                ))}
            </div>
            <div data-rise className="mt-4">
                {!passes ? (
                    <Skeleton lines={5} />
                ) : list.length === 0 ? (
                    <p className="text-[15px] leading-[1.6] text-ink-2">Nothing bright crosses here in a dark sky in the next two days. Switch to All for every pass.</p>
                ) : (
                    <div className={more ? "scroll-thin max-h-[46svh] overflow-y-auto pr-2" : ""}>
                        <PassRows list={list} tz={tz} now={now} onPass={onPass} selected={selected} />
                    </div>
                )}
                {passes && pool.length > 7 && (
                    <button onClick={() => setMore((m) => !m)} className="press mt-2 min-h-11 text-[14px] text-ink-2 underline decoration-white/20 underline-offset-4 hover:text-ink">
                        {more ? "Show fewer" : "Show every pass"}
                    </button>
                )}
            </div>
            {past.length > 0 && (
                <div data-rise className="mt-8">
                    <h3 className="mb-2 text-[13px] text-muted">Already went over in the last 12 hours</h3>
                    <PassRows list={past.slice(0, 3)} tz={tz} now={now} onPass={onPass} selected={selected} past />
                </div>
            )}
        </>
    )
}

function PassRows({ list, tz, now, onPass, selected, past }: { list: Pass[]; tz: string; now: number; onPass: (p: Pass) => void; selected: Pass | null; past?: boolean }) {
    let lastDay = ""
    return (
        <ul>
            {list.map((p) => {
                const day = fmtDay(p.start, tz)
                const head = day !== lastDay && !past
                lastDay = day
                const on = selected?.id === p.id && selected.start === p.start
                return (
                    <li key={p.id + ":" + p.start}>
                        {head && <div className="num pb-1 pt-2 font-mono text-[11px] text-muted">{day}</div>}
                        <button
                            onClick={() => onPass(p)}
                            aria-pressed={on}
                            className={`press-row row-hover -mx-2 grid w-[calc(100%+16px)] grid-cols-[52px_1fr_auto] items-center gap-3 rounded-xl px-2 py-2 text-left ${on ? "bg-white/[0.07]" : ""}`}
                        >
                            <span className="num font-mono text-[14px] text-ink">{fmtTime(p.start, tz)}</span>
                            <span className="min-w-0">
                                <span className="flex items-center gap-2 text-[14px] text-ink">
                                    {p.visible && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-label="Visible to the eye" />}
                                    <span className="truncate">{satName(p.name, p.id)}</span>
                                </span>
                                <span className="block truncate text-[12px] text-muted">
                                    {compassShort(p.startAz)} → {compassShort(p.endAz)} · {fmtDuration(p.end - p.start)}
                                    {past ? ` · ${fmtRelative(p.end, now)}` : ""}
                                </span>
                            </span>
                            <ElevationBar el={p.maxEl} />
                        </button>
                    </li>
                )
            })}
        </ul>
    )
}

function ElevationBar({ el }: { el: number }) {
    return (
        <span className="flex items-center gap-2" title={`Highest point ${Math.round(el)}° above the horizon`}>
            <span className="relative h-1 w-12 overflow-hidden rounded-full bg-white/[0.08]">
                <span className="absolute inset-y-0 left-0 rounded-full bg-ink-2" style={{ width: `${(el / 90) * 100}%` }} />
            </span>
            <span className="num w-7 text-right font-mono text-[12px] text-ink-2">{Math.round(el)}°</span>
        </span>
    )
}

// ── Meteor showers ────────────────────────────────────────────────

function ShowersChapter({ showers, tz, now }: { showers: ShowerForecast[]; tz: string; now: number }) {
    const lead = showers[0]
    const rest = showers.slice(1, 4)
    if (!lead) return null
    return (
        <>
            <Eyebrow>{lead.active ? "Meteor shower, active now" : "Next meteor shower"}</Eyebrow>
            <h2 data-split className="mt-4 text-[clamp(52px,7.5vw,112px)] font-medium leading-[0.9] tracking-[-0.045em]">
                {lead.name}
            </h2>
            <p data-rise className="mt-4 text-[17px] text-ink-2">
                Peak night {fmtDay(lead.nightStart, tz)} into {fmtDay(lead.nightStart + DAY, tz)}
                {lead.nightStart > now ? `, ${fmtRelative(lead.nightStart, now)}` : ""}
            </p>
            {lead.bestAt && lead.radiantAlt > 0 ? (
                <div data-rise className="mt-8">
                    <div className="flex items-baseline gap-3">
                        <Count value={lead.rate} className="text-[clamp(56px,6vw,84px)] font-medium leading-none tracking-[-0.04em] text-accent" />
                        <span className="text-[16px] text-ink-2">meteors an hour, at best</span>
                    </div>
                    <div className="mt-4 h-1 max-w-[420px] overflow-hidden rounded-full bg-white/[0.08]">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(1, lead.rate / 150) * 100}%` }} />
                    </div>
                    <p className="mt-5 max-w-[46ch] text-[15px] leading-[1.65] text-ink-2">
                        Best around {fmtTime(lead.bestAt, tz)}, when the radiant stands {Math.round(lead.radiantAlt)}° up in the {lead.dir}. Look anywhere, not at the
                        radiant: trails are longest away from it. That rate is for a dark site with the whole sky open; from a city expect a handful.{" "}
                        {lead.moonUpAtBest && lead.moonIllum > 0.5 ? `A ${Math.round(lead.moonIllum * 100)}% Moon will wash out the faint ones.` : "The Moon won’t get in the way."}
                    </p>
                    <p className="num mt-3 font-mono text-[12px] text-muted">
                        {lead.speed} km/s · debris of {lead.parent}
                    </p>
                </div>
            ) : (
                <p data-rise className="mt-8 max-w-[46ch] text-[16px] leading-[1.6] text-ink-2">
                    The radiant stays below your horizon during the dark hours, so few if any will reach your sky.
                </p>
            )}
            {rest.length > 0 && (
                <ul data-rise className="mt-10 space-y-2 border-t border-[var(--line)] pt-5">
                    {rest.map((s) => (
                        <li key={s.name} className="flex items-baseline justify-between gap-4 text-[14px]">
                            <span className="text-ink">{s.name}</span>
                            <span className="num font-mono text-[12px] text-muted">
                                {fmtDay(s.nightStart, tz)} · {s.radiantAlt > 0 ? `up to ${s.rate}/h` : "radiant below horizon"}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </>
    )
}

// ── The months ahead ──────────────────────────────────────────────

function useNeos() {
    const [neos, setNeos] = useState<Neo[] | null>(null)
    useEffect(() => {
        fetch("/api/neo")
            .then((r) => (r.ok ? r.json() : []))
            .then(setNeos)
            .catch(() => setNeos([]))
    }, [])
    return neos
}

/** Rough size from absolute magnitude, for albedo 0.25 to 0.05. */
function sizeRange(h: number) {
    const d = (p: number) => (1329 / Math.sqrt(p)) * 10 ** (-h / 5) * 1000
    const f = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`)
    return `${f(d(0.25))}–${f(d(0.05))} across`
}

function parseCad(s: string) {
    // "2026-Dec-06 13:29" in TDB, close enough to UTC for a calendar.
    const m = s.match(/(\d{4})-(\w{3})-(\d{2}) (\d{2}):(\d{2})/)
    if (!m) return NaN
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    return Date.UTC(+m[1], months.indexOf(m[2]), +m[3], +m[4], +m[5])
}

type Item = SkyEvent & { shower?: ShowerForecast }

function Ahead({ showers, events, neos, now, tz }: { showers: ShowerForecast[]; events: SkyEvent[]; neos: Neo[] | null; now: number; tz: string }) {
    const all: Item[] = [
        ...showers.map((s) => ({ id: "shower-" + s.name, kind: "shower" as const, title: s.name, at: s.nightStart, detail: "", shower: s })),
        ...events,
        ...(neos ?? [])
            .map((n) => ({ n, at: parseCad(n.date) }))
            .filter(({ at }) => at > now)
            .sort((a, b) => a.n.distAu - b.n.distAu)
            .slice(0, 4)
            .map(({ n, at }) => ({
                id: "neo-" + n.name + "-" + n.date,
                kind: "asteroid" as const,
                title: `Asteroid ${n.name.replace(/[()]/g, "").trim()}`,
                at,
                detail: `Comes within ${(n.distAu * LD_PER_AU).toFixed(1)} lunar distances of Earth at ${n.speedKms.toFixed(1)} km/s.${n.h != null ? ` Roughly ${sizeRange(n.h)}.` : ""} Telescope only, no risk.`,
                tag: `${(n.distAu * LD_PER_AU).toFixed(1)} LD`,
            })),
    ].sort((a, b) => a.at - b.at)
    const horizon = now + 120 * DAY
    const soon = all.filter((e) => e.at <= horizon && (!e.shower || e.shower.nightStart + DAY > now))
    // Eclipses are rare, so the next ones are worth listing even when they're far off.
    const later = all.filter((e) => e.at > horizon && e.kind === "eclipse").slice(0, 3)

    return (
        <>
            <Eyebrow>The next four months</Eyebrow>
            <h2 data-split className="mt-4 text-[clamp(34px,4.2vw,56px)] font-medium leading-[1.02] tracking-[-0.035em]">
                Worth stepping outside for
            </h2>
            <div data-rise className="scroll-thin -ml-2 mt-7 max-h-[50svh] overflow-y-auto pl-2 pr-3">
                <Timeline items={soon} tz={tz} />
                {neos == null && <p className="mt-4 pl-5 text-[13px] text-muted">Checking asteroid flybys…</p>}
                {later.length > 0 && (
                    <>
                        <h3 className="mb-3 mt-7 text-[13px] text-muted">Eclipses further out</h3>
                        <Timeline items={later} tz={tz} />
                    </>
                )}
            </div>
        </>
    )
}

function Timeline({ items, tz }: { items: Item[]; tz: string }) {
    return (
        <ol className="relative space-y-5 border-l border-[var(--line)] pl-5">
            {items.map((e) => (
                <li key={e.id} className="relative">
                    <span
                        className={`absolute -left-[24.5px] top-[7px] h-2 w-2 rounded-full ${e.kind === "shower" || e.tag === "Visible here" ? "bg-accent" : "border border-white/30 bg-bg"}`}
                        aria-hidden
                    />
                    <div className="num font-mono text-[11px] text-muted">
                        {e.shower ? `Night of ${fmtDay(e.shower.nightStart, tz)}` : fmtDate(e.at, tz)}
                        {e.shower?.active && <span className="ml-2 text-accent">active now</span>}
                        {!e.shower && e.tag && <span className={`ml-2 ${e.tag === "Visible here" ? "text-accent" : ""}`}>{e.tag}</span>}
                    </div>
                    <h3 className="mt-0.5 text-[15px] text-ink">{e.shower ? `${e.title} meteor shower` : e.title}</h3>
                    <p className="mt-1 text-[13px] leading-[1.55] text-ink-2">
                        {e.shower
                            ? e.shower.bestAt && e.shower.radiantAlt > 0
                                ? `Up to ${e.shower.rate} an hour from a dark site around ${fmtTime(e.shower.bestAt, tz)}, from the ${e.shower.dir}.`
                                : "The radiant stays below your horizon in the dark hours."
                            : e.detail}
                    </p>
                </li>
            ))}
        </ol>
    )
}

// ── Pass detail ───────────────────────────────────────────────────

function PassCard({ pass, place, now, onClose }: { pass: Pass; place: Place; now: number; onClose: () => void }) {
    const tz = place.timezone
    const v = seen(pass)
    const rows: [string, number, number, number][] = [
        ["Rises", pass.start, pass.startAz, 0],
        ["Highest", pass.peak, pass.peakAz, pass.maxEl],
        ["Sets", pass.end, pass.endAz, 0],
    ]
    return (
        <div>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="num font-mono text-[11px] text-muted">
                        {fmtDay(pass.start, tz)} · {pass.end < now ? fmtRelative(pass.end, now) : pass.start <= now ? "passing now" : fmtRelative(pass.start, now)}
                    </p>
                    <h2 className="mt-1 truncate text-[22px] font-medium tracking-[-0.02em]">{satName(pass.name, pass.id)}</h2>
                    <p className="text-[13px] text-muted">
                        {satKind(pass.name)} · NORAD {pass.id}
                    </p>
                </div>
                <button onClick={onClose} className="press -m-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-white/[0.06] hover:text-ink" aria-label="Close pass details">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                        <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                </button>
            </div>
            <SkyPlot pass={pass} tz={tz} className="mx-auto mt-3 block w-full max-w-[300px]" />
            <p className="mt-3 text-[14px] leading-[1.55] text-ink-2">
                {pass.visible
                    ? `Look ${compass(v.from[0])} at ${fmtTime(v.at, tz)}, ${Math.round(v.from[1])}° up. ${
                          v.top[2] - v.at > 30_000
                              ? `It climbs to ${Math.round(v.top[1])}° in the ${compass(v.top[0])} and fades or sets in the ${compass(v.to[0])} by ${fmtTime(v.until, tz)}.`
                              : `It sinks toward the ${compass(v.to[0])} and fades or sets by ${fmtTime(v.until, tz)}.`
                      } It looks like a steady star moving without blinking.`
                    : `It crosses in daylight or in Earth’s shadow, so you won’t see it with your eyes. It’s above your horizon for ${fmtDuration(pass.end - pass.start)}.`}
            </p>
            <dl className="num mt-4 grid grid-cols-3 gap-2 font-mono text-[12px]">
                {rows.map(([k, t, az, el]) => (
                    <div key={k} className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
                        <dt className="font-sans text-[12px] text-muted">{k}</dt>
                        <dd className="mt-1 text-[15px] text-ink">{fmtTime(t, tz)}</dd>
                        <dd className="text-muted">
                            {compassShort(az)} {Math.round(az)}°{el ? ` · ${Math.round(el)}°` : ""}
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    )
}

function Skeleton({ lines }: { lines: number }) {
    return (
        <div className="space-y-2.5" aria-label="Loading" role="status">
            {Array.from({ length: lines }).map((_, i) => (
                <div key={i} className="h-4 animate-pulse rounded bg-white/[0.06]" style={{ width: `${90 - i * 12}%` }} />
            ))}
        </div>
    )
}
