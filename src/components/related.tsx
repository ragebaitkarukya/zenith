"use client"
// "Go further": the encyclopedia entry, NASA's own pictures, the latest news and the right links
// for whatever a chapter is about, so nobody has to open a search engine.
import { useEffect, useRef, useState } from "react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import { useGSAP } from "@gsap/react"

gsap.registerPlugin(useGSAP, ScrollTrigger)
import type { Article } from "@/app/api/news/route"
import type { NasaImage } from "@/app/api/nasa/route"
import type { Wiki } from "@/app/api/wiki/route"
import type { Link } from "@/lib/catalog"

const cache = new Map<string, Promise<unknown>>()

export function useJSON<T>(url: string | null): T | null {
    const [v, setV] = useState<T | null>(null)
    useEffect(() => {
        if (!url) return
        let alive = true
        if (!cache.has(url))
            cache.set(
                url,
                fetch(url)
                    .then((r) => (r.ok ? r.json() : null))
                    .catch(() => null),
            )
        cache.get(url)!.then((d) => alive && setV(d as T))
        return () => {
            alive = false
        }
    }, [url])
    return v
}

const ago = (iso: string) => {
    const d = (Date.now() - new Date(iso).getTime()) / 86_400_000
    if (d < 1) return `${Math.max(1, Math.round(d * 24))} h ago`
    if (d < 30) return `${Math.round(d)} d ago`
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export function Ext({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
    return (
        <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
            {children}
        </a>
    )
}

function Card({ href, img, kicker, title, body, fit }: { href: string; img: string | null; kicker: string; title: string; body?: string; fit?: "contain" }) {
    return (
        <Ext
            href={href}
            className="group/card press-card relative flex w-[236px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[rgb(12_16_26/0.66)] backdrop-blur-md"
        >
            <span className="relative block aspect-[16/10] overflow-hidden bg-[rgb(255_255_255/0.03)]">
                {img && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={img}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className={`h-full w-full transition-transform duration-500 ease-[var(--ease-out)] group-hover/card:scale-[1.04] ${fit === "contain" ? "object-contain p-6" : "object-cover"}`}
                    />
                )}
            </span>
            <span className="flex flex-1 flex-col p-3.5">
                <span className="num font-mono text-[11px] text-muted">{kicker}</span>
                <span className="mt-1 line-clamp-2 text-[14px] leading-[1.35] text-ink">{title}</span>
                {body && <span className="mt-1.5 line-clamp-3 text-[12px] leading-[1.5] text-ink-2">{body}</span>}
                <span className="mt-auto flex items-center gap-1 pt-2.5 text-[12px] text-ice opacity-80 transition-opacity group-hover/card:opacity-100">
                    Open
                    <span aria-hidden className="transition-transform duration-200 group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5">
                        ↗
                    </span>
                </span>
            </span>
        </Ext>
    )
}

export default function Related({
    wiki,
    images,
    news,
    links = [],
    title = "Go further",
    newsCount = 3,
    imageCount = 2,
}: {
    wiki?: string | null
    images?: string | null
    news?: string | null
    links?: Link[]
    title?: string
    newsCount?: number
    imageCount?: number
}) {
    const w = useJSON<Wiki | null>(wiki ? `/api/wiki?t=${encodeURIComponent(wiki)}` : null)
    const pics = useJSON<NasaImage[]>(images ? `/api/nasa?q=${encodeURIComponent(images)}` : null)
    const arts = useJSON<Article[]>(news ? `/api/news?q=${encodeURIComponent(news)}` : null)
    const cards: React.ReactNode[] = []
    if (w)
        cards.push(<Card key="w" href={w.href} img={w.thumb} kicker="Wikipedia" title={w.title} body={w.extract} fit={w.thumb?.endsWith(".svg.png") ? "contain" : undefined} />)
    for (const p of (pics ?? []).slice(0, imageCount))
        cards.push(<Card key={p.id} href={p.href} img={p.thumb} kicker={`NASA${p.center ? ` · ${p.center}` : ""} · ${new Date(p.date).getFullYear()}`} title={p.title} />)
    for (const a of (arts ?? []).slice(0, newsCount)) cards.push(<Card key={a.url} href={a.url} img={a.image} kicker={`${a.site} · ${ago(a.at)}`} title={a.title} />)
    const strip = useRef<HTMLDivElement>(null)
    const n = cards.length
    // When the real cards replace the placeholders, they deal in from the right, one after another.
    useGSAP(
        () => {
            if (!n || !strip.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
            gsap.from(strip.current.children, {
                x: 56,
                opacity: 0,
                scale: 0.96,
                duration: 0.9,
                ease: "expo.out",
                stagger: 0.07,
                clearProps: "transform,opacity",
                scrollTrigger: { trigger: strip.current, start: "top 92%", once: true },
            })
        },
        { dependencies: [n > 0] },
    )
    const waiting = (wiki && w === null) || (images && pics === null) || (news && arts === null)
    if (!cards.length && !links.length && !waiting) return null
    return (
        <div data-rise className="mt-10">
            <p className="mb-3 flex items-center gap-3 font-mono text-[11px] text-muted">
                <span className="h-px w-6 bg-white/20" />
                {title}
            </p>
            {(cards.length > 0 || waiting) && (
                <div ref={strip} className="scroll-x -mx-6 flex snap-x gap-3 overflow-x-auto px-6 pb-2 sm:-mx-10 sm:px-10 lg:mx-0 lg:px-0">
                    {cards.length ? cards : [0, 1, 2].map((i) => <div key={i} className="h-[236px] w-[236px] shrink-0 animate-pulse rounded-2xl bg-white/[0.04]" />)}
                </div>
            )}
            {links.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-2">
                    {links.map((l) => (
                        <li key={l.href}>
                            <Ext
                                href={l.href}
                                className="press group/link inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--line)] bg-white/[0.025] px-3.5 text-[13px] text-ink-2 hover:border-white/25 hover:text-ink"
                            >
                                {l.label}
                                <span aria-hidden className="text-muted transition-transform duration-200 group-hover/link:-translate-y-px group-hover/link:translate-x-px">
                                    ↗
                                </span>
                            </Ext>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
