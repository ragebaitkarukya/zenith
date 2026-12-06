// The mark: the horizon, the dome of the sky over it, and one point at the very top, the zenith.
export function Mark({ size = 24, className = "" }: { size?: number; className?: string }) {
    return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden>
            <path d="M3 24h26" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M6 24a10 10 0 0 1 20 0" stroke="currentColor" strokeOpacity=".5" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="16" cy="14" r="2.8" fill="var(--color-accent, #3d6dff)" />
        </svg>
    )
}

export function Logo({ size = 22 }: { size?: number }) {
    return (
        <span className="flex items-center gap-2">
            <Mark size={size} />
            <span className="text-[16px] font-medium tracking-[-0.02em]">Zenith</span>
        </span>
    )
}
