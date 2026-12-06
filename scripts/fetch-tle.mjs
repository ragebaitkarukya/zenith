// Saves a snapshot of CelesTrak's orbital elements into public/tle, used when the live
// download is refused. Keeps the previous snapshot if CelesTrak says no.
import { writeFile, mkdir } from "node:fs/promises"

await mkdir("public/tle", { recursive: true })
for (const group of ["active", "visual", "stations"]) {
    try {
        const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`, { signal: AbortSignal.timeout(30000) })
        const body = await res.text()
        if (!res.ok || !body.includes("\n1 ")) throw new Error(`${res.status} ${body.slice(0, 80)}`)
        await writeFile(`public/tle/${group}.txt`, body)
        console.log(`tle: ${group} saved (${body.length} bytes)`)
    } catch (e) {
        console.log(`tle: ${group} kept previous snapshot (${e.message.split("\n")[0]})`)
    }
}
