import type { Metadata, Viewport } from "next"
import { GeistSans } from "geist/font/sans"
import { GeistMono } from "geist/font/mono"
import "./globals.css"

export const metadata: Metadata = {
    title: "Zenith · What's passing over your sky",
    description:
        "Type a town and see every satellite above it, when the ISS crosses next, and which meteor showers, eclipses and asteroid flybys you can catch from there.",
    openGraph: {
        title: "Zenith · What's passing over your sky",
        description: "Live satellites, ISS passes, meteor showers and eclipses for any place on Earth.",
        type: "website",
    },
    icons: { icon: "/icon.svg" },
}

export const viewport: Viewport = {
    themeColor: "#05070a",
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
            <body>{children}</body>
        </html>
    )
}
