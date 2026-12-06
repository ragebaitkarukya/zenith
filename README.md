<p align="center">
  <img src="docs/media/banner.png" alt="Zenith, what's crossing your sky tonight" width="100%">
</p>

<p align="center">
  <img src="docs/media/logo.svg" alt="" width="44"><br>
  <b>Zenith</b><br>
  Type a town and see every satellite above it, live, on a 3D globe.<br>
  Also shows the next ISS pass you can see, tonight's Moon and planets, meteor showers, eclipses and asteroid flybys.
</p>

<p align="center">
  <a href="#what-you-see">What you see</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#running-it-locally">Run it</a> ·
  <a href="#how-accurate-it-is">Accuracy</a> ·
  <a href="#data-sources">Data sources</a>
</p>

<p align="center">
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-05070a?style=flat-square">
  <img alt="three.js" src="https://img.shields.io/badge/three.js-react--three--fiber-05070a?style=flat-square">
  <img alt="SGP4" src="https://img.shields.io/badge/orbits-SGP4_in_a_web_worker-05070a?style=flat-square">
  <img alt="GSAP" src="https://img.shields.io/badge/motion-GSAP_ScrollTrigger-f4a24c?style=flat-square">
  <img alt="No API keys" src="https://img.shields.io/badge/API_keys-none-f4a24c?style=flat-square">
</p>

<p align="center">
  <img src="docs/media/hero.jpg" alt="The Zenith start screen: a dotted globe with every tracked satellite around it and a search box" width="100%">
</p>

---

More than ten thousand objects are in orbit right now, and a few hundred of them are above any given town at any moment. Most apps that track them show a flat map or a list of numbers. Zenith puts you on a globe instead. You pick your town, and the page scrolls through what's over your head: the satellites above your horizon this second, the ISS and when you can next see it, passes over the next two days, and what the Moon, planets and meteor showers are doing tonight.

Every satellite on the globe moves in real time. The positions come from the same orbit model that ground stations use (SGP4), computed in your browser from CelesTrak's published orbital elements.

## What you see

The page is one story told in seven screens. The globe stays behind the text, and the camera moves to a new shot as you scroll into each chapter.

| Chapter | What it shows | Camera |
|---|---|---|
| **Your place** | Local time, how dark the sky is, sunset, full darkness and sunrise | Your town, from a little south |
| **Above you** | A live count of objects above your horizon, a sky chart, and the highest ones by name | Low over your town, looking through the shell of satellites |
| **The ISS** | Where the station is now, its height, and a countdown to the next pass you can see | Follows the station along its orbit |
| **Passes** | Every pass in the next 48 hours, split into ones you could see and all of them, plus the last 12 hours | Over your town |
| **Tonight** | Moon phase, rise and set, and which planets are up while it's dark | Turned toward the night side |
| **Meteors** | The next or current shower, its best hour from your town and an hourly rate adjusted for the radiant's height and the Moon | Night side |
| **Months ahead** | New and full Moons, eclipses and whether they're visible from you, solstices, and close asteroid flybys from NASA JPL | Pulled back to the whole Earth |

<table>
  <tr>
    <td width="50%"><img src="docs/media/place.jpg" alt="Udaipur: local time, sky state and sunset, dark and sunrise times next to the globe"></td>
    <td width="50%"><img src="docs/media/above.jpg" alt="A live count of 364 objects above the horizon, with a sky chart and a list of the highest satellites"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/media/iss.jpg" alt="The ISS chapter: its position, height and a countdown to the next visible pass, with the camera following the station"></td>
    <td width="50%"><img src="docs/media/pass.jpg" alt="The passes list with one pass open: a sky chart of its path and where to look"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/media/meteors.jpg" alt="The Geminids: peak night, best time and expected meteors an hour from this town"></td>
    <td width="50%"><img src="docs/media/ahead.jpg" alt="A timeline of the next four months: asteroid flybys, new moon, meteor showers"></td>
  </tr>
</table>

Click any pass to open a sky chart of its path. North is up and east is on the left, as if you were lying on your back looking up. The part of the path where the satellite is sunlit and your sky is dark is drawn in amber, and the card tells you which way to face and when.

The clock in the corner runs at live speed by default. Switch it to 60× or 600× to watch the satellites stream across the globe. The ISS laps the planet in about nine seconds at 600×.

<p align="center">
  <img src="docs/media/mobile.jpg" alt="Zenith on a phone, showing the live count of objects above the horizon" width="300">
</p>

On a phone the globe sits behind the text and the page scrolls normally. Dragging to rotate the globe is turned off on touch screens so a finger on the globe still scrolls the page.

## How it works

```
 CelesTrak ──► /api/tle ──► web worker (SGP4) ──► positions ──► globe (three.js)
 (orbits)       cache 2 h      every satellite       two snapshots      draws in between
                                                      a second apart     every frame
 Open-Meteo ─► place search
 NASA JPL ───► /api/neo ──► asteroid flybys
 astronomy-engine (in the browser) ──► Sun, Moon, planets, eclipses, shower radiants
```

**Orbits.** The `/api/tle` route fetches three CelesTrak groups (`active`, `visual` and `stations`), well over ten thousand objects, and caches each for two hours. CelesTrak refuses a repeat download of the same group inside two hours, so the route keeps a disk cache and falls back to a snapshot in `public/tle/` that `pnpm tle` refreshes before each build.

**Propagation.** A web worker parses the elements with [satellite.js](https://github.com/shashwatak/satellite-js) and runs SGP4 for every object. The page asks for a snapshot one step ahead of the clock (one second at live speed), and the globe interpolates between the last two snapshots on every frame. Satellites glide instead of jumping, and the main thread never runs SGP4.

**Passes.** For your town the worker steps through 12 hours back and 48 hours ahead at one-minute intervals. It finds each rise and set and narrows the exact times by bisection. A pass counts as visible when the satellite is in sunlight and your Sun is more than 6° below the horizon. That's why most visible passes cluster in the hours after dusk and before dawn.

**Sky events.** [astronomy-engine](https://github.com/cosinekitty/astronomy) runs in the browser for the Sun, Moon and planets, Moon phases, lunar and solar eclipses, and equinoxes and solstices. Meteor shower rates start from the IAU's zenithal hourly rate. Zenith then scales it by the sine of the radiant's height from your town at the best dark hour and cuts it when a bright Moon is up. The figure you see is what a dark site near you could expect, not the textbook peak.

**The globe.** The land is 44,000 points on a Fibonacci sphere, kept where the Natural Earth land outline (from `world-atlas`) says there's land. One shader lights them by the real Sun direction for the current time, with a warm band along the terminator. The ocean has a faint specular glint, and the atmosphere is a back-faced shell with a rim falloff. Satellites are a single point cloud: grey for most, amber for the ones above your horizon.

**Scroll story.** Each chapter registers a GSAP ScrollTrigger. When a chapter crosses the middle of the screen it sets the camera shot, and the camera eases there exponentially. The text in each chapter rises in once. Drag the globe yourself and the camera stops following until the next chapter. With reduced motion on, the auto-rotate, the pulse rings, the text entrances and the counters are all switched off.

**The preloader** counts real work: fonts, the orbit download and the first frame of the globe. It never shows 100 before all three are done.

## What's in this repo

| Path | What it is |
|---|---|
| `src/app/api/tle/route.ts` | CelesTrak proxy with a two-hour cache, disk cache, snapshot fallback and backoff |
| `src/app/api/neo/route.ts` | NASA JPL close-approach query for the next 60 days, within 0.05 AU |
| `src/workers/orbits.worker.ts` | SGP4 for every object, pass prediction, visibility and ground tracks |
| `src/lib/use-orbits.ts` | The simulation clock, time warp and the snapshot feed the globe reads each frame |
| `src/lib/sky.ts` | Sun times, Moon, planets, meteor shower forecasts, eclipses and upcoming events |
| `src/components/globe.tsx` | The three.js scene: land, ocean and atmosphere shaders, satellites, ISS marker and camera shots |
| `src/components/app.tsx` | The scroll story, chapter rail, time warp control and pass card |
| `src/components/preloader.tsx` | The GSAP preloader |
| `src/components/sky-plot.tsx` | The polar sky chart for live satellites and single passes |
| `scripts/fetch-tle.mjs` | Saves a fresh orbit snapshot to `public/tle/` |

## Running it locally

You need Node 20 or newer and pnpm. No accounts or API keys.

```bash
pnpm install
pnpm tle        # optional: save a fresh orbit snapshot
pnpm dev        # http://localhost:3002
```

```bash
pnpm typecheck
pnpm build && pnpm start
```

`pnpm build` runs `pnpm tle` first. If CelesTrak refuses because the same group was downloaded in the last two hours, the script keeps the snapshot already in `public/tle/` and the build carries on.

## How accurate it is

- **Positions** are good to a few kilometres for most objects within a day or two of the elements' epoch. That's well under the width of a dot on the globe, and plenty to say where to look. They drift for objects that are manoeuvring or about to re-enter.
- **Pass times** are good to within a few seconds. Whether a pass is "visible" is a geometric test (sunlit satellite, dark sky). Zenith doesn't estimate brightness, so some passes it marks visible will be too faint to see with the naked eye.
- **Meteor rates** are a best case for a dark site. From a city you'll see a fraction of them.
- **Asteroid times** come from JPL in TDB, which is about a minute off UTC. That doesn't matter for a calendar.

## Data sources

- Orbital elements: [CelesTrak](https://celestrak.org), by T.S. Kelso
- Place search: [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api), built on GeoNames
- Asteroid close approaches: [NASA JPL SBDB Close-Approach Data API](https://ssd-api.jpl.nasa.gov/doc/cad.html)
- Sun, Moon, planets and eclipses: [astronomy-engine](https://github.com/cosinekitty/astronomy) by Don Cross
- Meteor shower dates, radiants and rates: IAU Meteor Data Center and the IMO calendar
- Land outline: [Natural Earth](https://www.naturalearthdata.com) via `world-atlas`

---

<p align="center">
  <img src="docs/media/logo.svg" alt="" width="28"><br>
  <sub>Made by Manas Dhanawat. Look up.</sub>
</p>
