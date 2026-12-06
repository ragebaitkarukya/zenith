"use client"

import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { useEffect, useMemo, useRef, useState } from "react"
import * as THREE from "three"
import { feature } from "topojson-client"
import land110 from "world-atlas/land-110m.json"
import type { Topology, GeometryCollection } from "topojson-specification"
import * as A from "astronomy-engine"
import type { Place } from "@/lib/types"
import { simNow, type OrbitFeed } from "@/lib/use-orbits"

const ACCENT = new THREE.Color("#5583ff")
const ICE = new THREE.Color("#a9c1ff")

/** lat/lon in degrees → unit vector in the scene frame (ECF x, z, -y). */
export function toScene(lat: number, lon: number, r = 1) {
    const la = (lat * Math.PI) / 180
    const lo = (lon * Math.PI) / 180
    return new THREE.Vector3(r * Math.cos(la) * Math.cos(lo), r * Math.sin(la), -r * Math.cos(la) * Math.sin(lo))
}

/** Direction of the Sun in the Earth-fixed scene frame. */
function sunDirection(t: number) {
    const d = new Date(t)
    const o = new A.Observer(0, 0, 0)
    const eq = A.Equator(A.Body.Sun, d, o, true, true)
    const gast = A.SiderealTime(d)
    const lon = (((eq.ra - gast) * 15 + 540) % 360) - 180
    return toScene(eq.dec, lon).normalize()
}

// ── Land as an even field of dots ─────────────────────────────────

function landDots(count: number) {
    const W = 1440
    const H = 720
    const canvas = document.createElement("canvas")
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!
    const topo = land110 as unknown as Topology<{ land: GeometryCollection }>
    const geo = feature(topo, topo.objects.land) as unknown as GeoJSON.FeatureCollection
    ctx.fillStyle = "#fff"
    for (const f of geo.features) {
        const g = f.geometry
        const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []
        for (const poly of polys) {
            ctx.beginPath()
            for (const ring of poly) {
                ring.forEach(([lon, lat], i) => {
                    const x = ((lon + 180) / 360) * W
                    const y = ((90 - lat) / 180) * H
                    if (i === 0) ctx.moveTo(x, y)
                    else ctx.lineTo(x, y)
                })
                ctx.closePath()
            }
            ctx.fill("evenodd")
        }
    }
    const data = ctx.getImageData(0, 0, W, H).data
    const pts: number[] = []
    const golden = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2
        const r = Math.sqrt(1 - y * y)
        const th = golden * i
        const x = Math.cos(th) * r
        const z = Math.sin(th) * r
        const lat = (Math.asin(y) * 180) / Math.PI
        const lon = (Math.atan2(-z, x) * 180) / Math.PI
        const px = Math.min(W - 1, Math.floor(((lon + 180) / 360) * W))
        const py = Math.min(H - 1, Math.floor(((90 - lat) / 180) * H))
        if (data[(py * W + px) * 4] > 128) pts.push(x, y, z)
    }
    return new Float32Array(pts)
}

const dotVert = /* glsl */ `
uniform vec3 uSun;
uniform float uSize;
varying float vLight;
varying float vFacing;
void main() {
    vec3 n = normalize(position);
    vLight = dot(n, uSun);
    vec4 mv = modelViewMatrix * vec4(position * 1.002, 1.0);
    vec3 viewN = normalize(normalMatrix * n);
    vFacing = clamp(dot(viewN, normalize(-mv.xyz)), 0.0, 1.0);
    gl_PointSize = uSize * (0.55 + 0.45 * vFacing) * (3.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
}`

const dotFrag = /* glsl */ `
varying float vLight;
varying float vFacing;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float day = smoothstep(-0.12, 0.35, vLight);
    vec3 night = vec3(0.36, 0.46, 0.66);
    vec3 lit = vec3(0.95, 0.93, 0.88);
    // A warm band where day turns into night.
    float dusk = exp(-pow((vLight + 0.02) / 0.11, 2.0));
    vec3 col = mix(night, lit, day) + vec3(0.98, 0.58, 0.24) * dusk * 0.85;
    float a = mix(0.58, 1.0, day) * smoothstep(0.5, 0.32, d) * (0.35 + 0.65 * vFacing);
    gl_FragColor = vec4(col, a);
}`

function Land({ sun }: { sun: THREE.Vector3 }) {
    const geom = useMemo(() => {
        const g = new THREE.BufferGeometry()
        g.setAttribute("position", new THREE.BufferAttribute(landDots(44000), 3))
        return g
    }, [])
    const mat = useMemo(
        () =>
            new THREE.ShaderMaterial({
                uniforms: { uSun: { value: sun }, uSize: { value: 2.7 } },
                vertexShader: dotVert,
                fragmentShader: dotFrag,
                transparent: true,
                depthWrite: false,
            }),
        [sun],
    )
    const dpr = useThree((s) => s.viewport.dpr)
    useEffect(() => {
        mat.uniforms.uSize.value = 2.7 * dpr
    }, [dpr, mat])
    return <points geometry={geom} material={mat} />
}

// ── The dark body of the Earth and its atmosphere ─────────────────

const oceanFrag = /* glsl */ `
uniform vec3 uSun;
varying vec3 vN;
varying vec3 vView;
void main() {
    float l = dot(normalize(vN), uSun);
    float day = smoothstep(-0.15, 0.4, l);
    vec3 col = mix(vec3(0.012, 0.018, 0.034), vec3(0.03, 0.06, 0.11), day);
    // A soft glint of sunlight on the ocean.
    vec3 h = normalize(uSun + normalize(vView));
    col += vec3(0.35, 0.42, 0.5) * pow(max(dot(normalize(vN), h), 0.0), 140.0) * day * 0.14;
    gl_FragColor = vec4(col, 1.0);
}`

const oceanVert = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
void main() {
    vN = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vView = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
}`

const atmoVert = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
void main() {
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
}`

const atmoFrag = /* glsl */ `
uniform vec3 uSunView;
varying vec3 vN;
varying vec3 vView;
void main() {
    float rim = 1.0 - abs(dot(vN, vView));
    float glow = pow(rim, 4.5);
    float lit = smoothstep(-0.35, 0.6, dot(vN, uSunView));
    vec3 col = mix(vec3(0.14, 0.22, 0.48), vec3(0.42, 0.68, 1.0), lit);
    gl_FragColor = vec4(col, glow * (0.25 + 0.75 * lit) * 0.9);
}`

function Body({ sun }: { sun: THREE.Vector3 }) {
    const ocean = useMemo(
        () => new THREE.ShaderMaterial({ uniforms: { uSun: { value: sun } }, vertexShader: oceanVert, fragmentShader: oceanFrag }),
        [sun],
    )
    const atmo = useMemo(
        () =>
            new THREE.ShaderMaterial({
                uniforms: { uSunView: { value: new THREE.Vector3() } },
                vertexShader: atmoVert,
                fragmentShader: atmoFrag,
                transparent: true,
                side: THREE.BackSide,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        [],
    )
    const camera = useThree((s) => s.camera)
    useFrame(() => {
        atmo.uniforms.uSunView.value.copy(sun).transformDirection(camera.matrixWorldInverse)
    })
    return (
        <>
            <mesh material={ocean}>
                <sphereGeometry args={[0.995, 96, 96]} />
            </mesh>
            <mesh material={atmo} scale={1.075}>
                <sphereGeometry args={[1, 64, 64]} />
            </mesh>
        </>
    )
}

// ── Every tracked object ──────────────────────────────────────────

const satVert = /* glsl */ `
attribute float aAbove;
attribute float aHi;
uniform float uSize;
varying float vAbove;
varying float vHi;
varying float vDepth;
void main() {
    vAbove = aAbove;
    vHi = aHi;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    float s = uSize * (1.0 + aAbove * 0.6 + aHi * 2.4);
    gl_PointSize = s * (3.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
}`

const satFrag = /* glsl */ `
uniform vec3 uAccent;
varying float vAbove;
varying float vHi;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    vec3 base = vec3(0.80, 0.82, 0.86);
    vec3 col = mix(base, uAccent, max(vAbove, vHi));
    float a = core * mix(0.7, 1.0, max(vAbove, vHi));
    gl_FragColor = vec4(col, a);
}`

/** Fills `out` with every object's position at the current sim time, between two snapshots. */
function interpolate(f: OrbitFeed, out: Float32Array) {
    if (!f.prev || !f.next) return false
    const span = f.tNext - f.tPrev
    const a = span > 0 ? Math.min(1.25, Math.max(0, (simNow(f) - f.tPrev) / span)) : 1
    const p = f.prev
    const n = f.next
    for (let i = 0; i < out.length; i++) out[i] = p[i] + (n[i] - p[i]) * a
    return true
}

function Satellites({ feed, live }: { feed: React.RefObject<OrbitFeed>; live: React.RefObject<Float32Array | null> }) {
    const geom = useMemo(() => new THREE.BufferGeometry(), [])
    const mat = useMemo(
        () =>
            new THREE.ShaderMaterial({
                uniforms: { uSize: { value: 2.6 }, uAccent: { value: ACCENT } },
                vertexShader: satVert,
                fragmentShader: satFrag,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            }),
        [],
    )
    const dpr = useThree((s) => s.viewport.dpr)
    const seen = useRef(-1)
    useFrame(() => {
        const f = feed.current
        if (!f?.next) return
        const n = f.next.length / 3
        let pos = geom.getAttribute("position") as THREE.BufferAttribute | undefined
        if (!pos || pos.count !== n) {
            geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3))
            geom.setAttribute("aAbove", new THREE.BufferAttribute(new Float32Array(n), 1))
            geom.setAttribute("aHi", new THREE.BufferAttribute(new Float32Array(n), 1))
            geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10)
            pos = geom.getAttribute("position") as THREE.BufferAttribute
            seen.current = -1
        }
        // Positions move every frame.
        if (interpolate(f, pos.array as Float32Array)) pos.needsUpdate = true
        live.current = pos.array as Float32Array
        // Flags only change when a new snapshot arrives.
        if (f.version !== seen.current) {
            seen.current = f.version
            const aa = (geom.getAttribute("aAbove") as THREE.BufferAttribute).array as Float32Array
            const ha = (geom.getAttribute("aHi") as THREE.BufferAttribute).array as Float32Array
            for (let i = 0; i < n; i++) {
                aa[i] = f.above ? f.above[i] : 0
                ha[i] = f.ids && f.highlight.has(f.ids[i]) ? 1 : 0
            }
            geom.getAttribute("aAbove").needsUpdate = true
            geom.getAttribute("aHi").needsUpdate = true
            mat.uniforms.uSize.value = 2.6 * dpr
        }
    })
    return <points geometry={geom} material={mat} frustumCulled={false} />
}

function labelMaterial(text: string, color: string) {
    const c = document.createElement("canvas")
    const x = c.getContext("2d")!
    const font = "500 30px ui-monospace, SFMono-Regular, Menlo, monospace"
    x.font = font
    const w = Math.ceil(x.measureText(text).width) + 12
    c.width = w
    c.height = 48
    x.font = font
    x.fillStyle = color
    x.textBaseline = "middle"
    x.fillText(text, 4, 25)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return { mat: new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }), aspect: w / 48 }
}

/** A ring and a drawn label that ride on one satellite. Drawn, not DOM, so it hides behind the Earth. */
function SatMarker({
    feed,
    id,
    label,
    color = "#5583ff",
    pulse = false,
    size = 1,
}: {
    feed: React.RefObject<OrbitFeed>
    id: number
    label?: string
    color?: string
    pulse?: boolean
    size?: number
}) {
    const group = useRef<THREE.Group>(null)
    const halo = useRef<THREE.Mesh>(null)
    const idx = useRef({ ids: null as Int32Array | null, i: -1 })
    const col = useMemo(() => new THREE.Color(color), [color])
    const text = useMemo(() => (label ? labelMaterial(label, color) : null), [label, color])
    useEffect(() => () => text?.mat.map?.dispose(), [text])
    useFrame(({ clock, camera }) => {
        const f = feed.current
        const g = group.current
        if (!g || !f?.prev || !f.next || !f.ids) return
        if (idx.current.ids !== f.ids) idx.current = { ids: f.ids, i: f.ids.indexOf(id) }
        const i0 = idx.current.i
        if (i0 < 0) {
            g.visible = false
            return
        }
        const i = i0 * 3
        const span = f.tNext - f.tPrev
        const a = span > 0 ? Math.min(1.25, Math.max(0, (simNow(f) - f.tPrev) / span)) : 1
        g.position.set(
            f.prev[i] + (f.next[i] - f.prev[i]) * a,
            f.prev[i + 1] + (f.next[i + 1] - f.prev[i + 1]) * a,
            f.prev[i + 2] + (f.next[i + 2] - f.prev[i + 2]) * a,
        )
        g.quaternion.copy(camera.quaternion)
        // About the same size on screen however close the camera comes.
        g.scale.setScalar(size * Math.min(1, Math.max(0.5, camera.position.distanceTo(g.position) / 3)))
        g.visible = true
        if (halo.current) {
            const k = pulse ? (clock.elapsedTime % 2) / 2 : 0.35
            halo.current.scale.setScalar(1 + k * 1.6)
            ;(halo.current.material as THREE.MeshBasicMaterial).opacity = pulse ? 0.5 * (1 - k) : 0.7
        }
    })
    // Remount-safe: reset the index cache when the id changes.
    useEffect(() => {
        idx.current = { ids: null, i: -1 }
    }, [id])
    return (
        <group ref={group} visible={false}>
            <mesh>
                <circleGeometry args={[0.009, 24]} />
                <meshBasicMaterial color={col} />
            </mesh>
            <mesh ref={halo}>
                <ringGeometry args={[0.016, 0.019, 32]} />
                <meshBasicMaterial color={col} transparent depthWrite={false} />
            </mesh>
            {text && <sprite position={[0.03 + 0.012 * text.aspect, 0.022, 0]} scale={[0.024 * text.aspect, 0.024, 1]} material={text.mat} />}
        </group>
    )
}

// ── Pointing at satellites ────────────────────────────────────────

/**
 * Finds the satellite nearest the pointer in screen space, skipping any behind the Earth.
 * Hover is reported as the id changes; a click (not a drag) picks it.
 */
function Picker({
    live,
    feed,
    onHover,
    onPick,
}: {
    live: React.RefObject<Float32Array | null>
    feed: React.RefObject<OrbitFeed>
    onHover?: (id: number | null) => void
    onPick?: (id: number) => void
}) {
    const gl = useThree((s) => s.gl)
    const camera = useThree((s) => s.camera)
    const st = useRef({ x: 0, y: 0, inside: false, down: null as null | { x: number; y: number }, id: -1, frame: 0 })
    const m = useMemo(() => new THREE.Matrix4(), [])
    const cb = useRef({ onHover, onPick })
    cb.current = { onHover, onPick }

    const nearest = (px: number, py: number, radius: number) => {
        const arr = live.current
        const ids = feed.current?.ids
        if (!arr || !ids) return -1
        const el = gl.domElement
        const w = el.clientWidth
        const h = el.clientHeight
        m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        const e = m.elements
        const c = camera.position
        let best = -1
        let bestD = radius * radius
        const n = Math.min(ids.length, arr.length / 3)
        for (let i = 0; i < n; i++) {
            const x = arr[i * 3]
            const y = arr[i * 3 + 1]
            const z = arr[i * 3 + 2]
            const cw = e[3] * x + e[7] * y + e[11] * z + e[15]
            if (cw <= 0) continue
            const sx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / cw + 1) * 0.5 * w
            const sy = (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / cw) * 0.5 * h
            const d = (sx - px) ** 2 + (sy - py) ** 2
            if (d >= bestD) continue
            // Hidden if the line of sight meets the Earth first.
            const dx = x - c.x
            const dy = y - c.y
            const dz = z - c.z
            const len = Math.hypot(dx, dy, dz)
            const b = (c.x * dx + c.y * dy + c.z * dz) / len
            const disc = b * b - (c.x * c.x + c.y * c.y + c.z * c.z - 1)
            if (disc > 0 && -b - Math.sqrt(disc) < len) continue
            best = i
            bestD = d
        }
        return best >= 0 ? ids[best] : -1
    }

    useEffect(() => {
        const el = gl.domElement
        const local = (e: PointerEvent) => {
            const r = el.getBoundingClientRect()
            return { x: e.clientX - r.left, y: e.clientY - r.top }
        }
        const move = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return
            const p = local(e)
            st.current.x = p.x
            st.current.y = p.y
            st.current.inside = true
        }
        const leave = () => {
            st.current.inside = false
        }
        const down = (e: PointerEvent) => {
            st.current.down = { x: e.clientX, y: e.clientY }
        }
        const up = (e: PointerEvent) => {
            const d = st.current.down
            st.current.down = null
            if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return
            const p = local(e)
            const id = nearest(p.x, p.y, e.pointerType === "mouse" ? 14 : 26)
            if (id >= 0) cb.current.onPick?.(id)
        }
        el.addEventListener("pointermove", move)
        el.addEventListener("pointerleave", leave)
        el.addEventListener("pointerdown", down)
        el.addEventListener("pointerup", up)
        return () => {
            el.removeEventListener("pointermove", move)
            el.removeEventListener("pointerleave", leave)
            el.removeEventListener("pointerdown", down)
            el.removeEventListener("pointerup", up)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gl])

    useFrame(() => {
        const s = st.current
        // Satellites move under a still pointer too, so check a few times a second.
        if (++s.frame % 3) return
        const id = s.inside && !s.down ? nearest(s.x, s.y, 14) : -1
        if (id !== s.id) {
            s.id = id
            gl.domElement.style.cursor = id >= 0 ? "pointer" : ""
            cb.current.onHover?.(id >= 0 ? id : null)
        }
    })
    return null
}

// ── A faint field of stars far behind everything ──────────────────

function Stars() {
    const geom = useMemo(() => {
        const n = 2600
        const p = new Float32Array(n * 3)
        const b = new Float32Array(n)
        let seed = 7
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        for (let i = 0; i < n; i++) {
            const u = rnd() * 2 - 1
            const t = rnd() * Math.PI * 2
            const r = Math.sqrt(1 - u * u)
            p.set([r * Math.cos(t) * 40, u * 40, r * Math.sin(t) * 40], i * 3)
            b[i] = Math.pow(rnd(), 3)
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute("position", new THREE.BufferAttribute(p, 3))
        g.setAttribute("aB", new THREE.BufferAttribute(b, 1))
        return g
    }, [])
    const mat = useMemo(
        () =>
            new THREE.ShaderMaterial({
                uniforms: { uDpr: { value: 1 } },
                vertexShader: `attribute float aB; uniform float uDpr; varying float vB; void main(){ vB=aB; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=(0.8+aB*2.2)*uDpr; gl_Position=projectionMatrix*mv; }`,
                fragmentShader: `varying float vB; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vec3(0.75,0.82,1.0), (0.18+vB*0.6)*smoothstep(0.5,0.0,d)); }`,
                transparent: true,
                depthWrite: false,
            }),
        [],
    )
    const dpr = useThree((s) => s.viewport.dpr)
    useEffect(() => {
        mat.uniforms.uDpr.value = dpr
    }, [dpr, mat])
    return <points geometry={geom} material={mat} frustumCulled={false} />
}

/** A launch pad, marked while its launch is on screen. */
function PadMark({ site }: { site: { lat: number; lon: number } }) {
    const ring = useRef<THREE.Mesh>(null)
    const pos = useMemo(() => toScene(site.lat, site.lon, 1.001), [site])
    const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()), [pos])
    useFrame(({ clock }) => {
        if (!ring.current) return
        const k = (clock.elapsedTime % 1.8) / 1.8
        ring.current.scale.setScalar(0.004 + k * 0.04)
        ;(ring.current.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k)
    })
    return (
        <group position={pos} quaternion={quat}>
            <mesh>
                <circleGeometry args={[0.007, 24]} />
                <meshBasicMaterial color={ICE} />
            </mesh>
            <mesh ref={ring}>
                <ringGeometry args={[0.8, 1, 48]} />
                <meshBasicMaterial color={ICE} transparent depthWrite={false} />
            </mesh>
            <mesh position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.0014, 0.0004, 0.2, 6]} />
                <meshBasicMaterial color={ICE} transparent opacity={0.85} />
            </mesh>
        </group>
    )
}

// ── The selected satellite's orbit ────────────────────────────────

function Track({ pts }: { pts: Float32Array | null }) {
    const line = useMemo(() => {
        const g = new THREE.BufferGeometry()
        const m = new THREE.LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.6 })
        return new THREE.Line(g, m)
    }, [])
    useEffect(() => {
        if (!pts || pts.length < 6) {
            line.visible = false
            return
        }
        line.geometry.setAttribute("position", new THREE.BufferAttribute(pts, 3))
        line.geometry.computeBoundingSphere()
        line.visible = true
    }, [pts, line])
    return <primitive object={line} />
}

// ── The chosen place and its sky ──────────────────────────────────

function PlaceMark({ place }: { place: Place }) {
    const ring = useRef<THREE.Mesh>(null)
    const pos = useMemo(() => toScene(place.lat, place.lon, 1.001), [place])
    const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()), [pos])
    // Ground radius where a satellite 550 km up stands 10° above the horizon (~1,800 km).
    const sky = useMemo(() => {
        const Re = 6371
        const h = 550
        const el = (10 * Math.PI) / 180
        return Math.sin(Math.acos((Re / (Re + h)) * Math.cos(el)) - el)
    }, [])
    const skyOffset = useMemo(() => Math.cos(Math.asin(sky)), [sky])
    const still = useMemo(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, [])
    useFrame(({ clock }) => {
        if (!ring.current) return
        if (still) {
            ring.current.scale.setScalar(0.03)
            ;(ring.current.material as THREE.MeshBasicMaterial).opacity = 0.5
            return
        }
        const k = (clock.elapsedTime % 2.4) / 2.4
        ring.current.scale.setScalar(0.004 + k * 0.05)
        ;(ring.current.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k)
    })
    return (
        <group>
            <group position={pos} quaternion={quat}>
                <mesh>
                    <circleGeometry args={[0.006, 24]} />
                    <meshBasicMaterial color={ACCENT} />
                </mesh>
                <mesh ref={ring}>
                    <ringGeometry args={[0.8, 1, 48]} />
                    <meshBasicMaterial color={ACCENT} transparent depthWrite={false} />
                </mesh>
                <mesh position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.0012, 0.0012, 0.12, 6]} />
                    <meshBasicMaterial color={ACCENT} transparent opacity={0.8} />
                </mesh>
            </group>
            <group position={pos.clone().normalize().multiplyScalar(skyOffset * 1.001)} quaternion={quat}>
                <mesh>
                    <ringGeometry args={[sky - 0.0025, sky, 128]} />
                    <meshBasicMaterial color={ACCENT} transparent opacity={0.55} depthWrite={false} side={THREE.DoubleSide} />
                </mesh>
                <mesh>
                    <circleGeometry args={[sky, 96]} />
                    <meshBasicMaterial color={ACCENT} transparent opacity={0.05} depthWrite={false} side={THREE.DoubleSide} />
                </mesh>
            </group>
        </group>
    )
}

// ── Camera shots, set by the scroll chapter ───────────────────────

export type Shot = "intro" | "place" | "up" | "sky" | "iss" | "night" | "wide" | "site"

function follow(feed: OrbitFeed, index: number, dist: number) {
    if (!feed.next || index < 0) return null
    const i = index * 3
    const v = new THREE.Vector3(feed.next[i], feed.next[i + 1], feed.next[i + 2]).normalize()
    // Just above the satellite, so it sits mid-frame with the Earth turning under it.
    return v.add(new THREE.Vector3(0, 0.06, 0)).normalize().multiplyScalar(dist)
}

function shotTarget(
    shot: Shot,
    place: Place | null,
    sun: THREE.Vector3,
    feed: OrbitFeed,
    site: { lat: number; lon: number } | null,
    focusIndex: number,
): THREE.Vector3 | null {
    if (focusIndex >= 0) return follow(feed, focusIndex, 2.5)
    if (shot === "site" && site) return toScene(site.lat - 16, site.lon + 6).multiplyScalar(3.1)
    if (shot === "intro" || !place) return null
    const here = toScene(place.lat, place.lon)
    switch (shot) {
        case "place":
            return toScene(place.lat - 12, place.lon + 4).multiplyScalar(3.7)
        case "up":
            // Straight down the zenith line, so the place sits dead centre.
            return here.clone().multiplyScalar(2.4)
        case "sky":
            return toScene(place.lat - 17, place.lon + 3).multiplyScalar(2.6)
        case "night": {
            const d = here.clone().multiplyScalar(0.55).add(sun.clone().negate().multiplyScalar(0.45)).normalize()
            d.y += 0.18
            return d.normalize().multiplyScalar(3.3)
        }
        case "wide":
            return toScene(place.lat + 18, place.lon - 40).multiplyScalar(6.2)
        case "iss":
            return follow(feed, feed.issIndex, 2.3) ?? here.multiplyScalar(3.5)
        default:
            return null
    }
}

function CameraRig({
    shot,
    place,
    sun,
    feed,
    controls,
    site,
    focus,
}: {
    shot: Shot
    place: Place | null
    sun: THREE.Vector3
    feed: React.RefObject<OrbitFeed>
    controls: React.RefObject<any>
    site: { lat: number; lon: number } | null
    focus: number | null
}) {
    const camera = useThree((s) => s.camera)
    const userMoved = useRef(false)
    const focusIdx = useRef({ id: -1, ids: null as Int32Array | null, i: -1 })
    useEffect(() => {
        userMoved.current = false
    }, [shot, place, site, focus])
    useEffect(() => {
        const c = controls.current
        if (!c) return
        const stop = () => (userMoved.current = true)
        c.addEventListener("start", stop)
        return () => c.removeEventListener("start", stop)
    }, [controls])
    useFrame((_, dt) => {
        if (userMoved.current) return
        const f = feed.current
        let fi = -1
        if (focus != null && f.ids) {
            if (focusIdx.current.id !== focus || focusIdx.current.ids !== f.ids) focusIdx.current = { id: focus, ids: f.ids, i: f.ids.indexOf(focus) }
            fi = focusIdx.current.i
        }
        const target = shotTarget(shot, place, sun, f, site, fi)
        if (!target) return
        const k = 1 - Math.exp(-dt * (shot === "iss" || fi >= 0 ? 2.6 : 1.8))
        const r = THREE.MathUtils.lerp(camera.position.length(), target.length(), k)
        const dir = camera.position.clone().normalize().lerp(target.clone().normalize(), k).normalize()
        camera.position.copy(dir.multiplyScalar(r))
        camera.lookAt(0, 0, 0)
    })
    return null
}

/** Slides the globe sideways in the frame, so text can sit beside it. */
function ViewShift({ shift, lift }: { shift: number; lift: number }) {
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
    const size = useThree((s) => s.size)
    const cur = useRef({ x: shift, y: lift })
    useFrame((_, dt) => {
        const k = 1 - Math.exp(-dt * 3)
        const c = cur.current
        c.x += (shift - c.x) * k
        c.y += (lift - c.y) * k
        const { width: w, height: h } = size
        if (Math.abs(c.x) < 0.001 && Math.abs(c.y) < 0.001) camera.clearViewOffset()
        else camera.setViewOffset(w, h, -w * c.x, h * c.y, w, h)
    })
    return null
}

function Scene({ place, feed, track, shot, shift, lift = 0, site = null, focus = null, hover = null, spot = [], arrive = true, onHover, onPick }: GlobeProps) {
    const live = useRef<Float32Array | null>(null)
    const arrival = useRef(arrive ? 1 : 0)
    const sun = useMemo(() => sunDirection(Date.now()), [])
    const controls = useRef<any>(null)
    const sunAt = useRef(Date.now())
    const camera = useThree((s) => s.camera)
    // On a phone the globe sits under the page, so a finger on it should scroll the page.
    const [fine, setFine] = useState(true)
    const [still, setStill] = useState(false)
    useEffect(() => {
        setFine(window.matchMedia("(pointer: fine)").matches)
        setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    }, [])
    // Open side-on to the Sun, looking down on land just past the evening terminator.
    useEffect(() => {
        const sunLon = (Math.atan2(-sun.z, sun.x) * 180) / Math.PI
        // Start far out; the camera falls in once the preloader lifts.
        camera.position.copy(toScene(16, sunLon + 98).multiplyScalar(arrival.current >= 1 ? 4.6 : 16))
        camera.lookAt(0, 0, 0)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [camera, sun])
    useFrame((_, dt) => {
        if (arrive && arrival.current < 1 && shot === "intro") {
            arrival.current = still ? 1 : Math.min(1, arrival.current + dt / 2.6)
            const e = 1 - Math.pow(1 - arrival.current, 4)
            camera.position.setLength(16 + (4.6 - 16) * e)
        }
        // The Sun follows the simulation clock, so time warp sweeps day and night across the globe.
        const t = feed.current ? simNow(feed.current) : Date.now()
        if (Math.abs(t - sunAt.current) > 20_000) {
            sun.copy(sunDirection(t))
            sunAt.current = t
        }
    })
    return (
        <>
            <Body sun={sun} />
            <Land sun={sun} />
            <Stars />
            <Satellites feed={feed} live={live} />
            <SatMarker feed={feed} id={25544} label="ISS" pulse />
            {spot.map((s) => (
                <SatMarker key={s.id} feed={feed} id={s.id} label={s.label} size={0.8} />
            ))}
            {focus != null && focus !== 25544 && <SatMarker key={"f" + focus} feed={feed} id={focus} color="#ffffff" pulse />}
            {hover != null && hover !== focus && <SatMarker key={"h" + hover} feed={feed} id={hover} color="#ffffff" />}
            <Track pts={track} />
            {place && <PlaceMark place={place} />}
            {site && shot === "site" && <PadMark site={site} />}
            <Picker live={live} feed={feed} onHover={onHover} onPick={onPick} />
            <CameraRig shot={shot} place={place} sun={sun} feed={feed} controls={controls} site={site} focus={focus} />
            <ViewShift shift={shift} lift={lift} />
            <OrbitControls
                ref={controls}
                enablePan={false}
                enableRotate={fine}
                enableZoom={false}
                enableDamping
                dampingFactor={0.08}
                rotateSpeed={0.45}
                autoRotate={shot === "intro" && focus == null && !still}
                autoRotateSpeed={0.35}
            />
        </>
    )
}

type GlobeProps = {
    place: Place | null
    feed: React.RefObject<OrbitFeed>
    track: Float32Array | null
    shot: Shot
    /** Fraction of the width to slide the globe right (negative: left). */
    shift: number
    /** Fraction of the height to raise the globe. */
    lift?: number
    /** A launch pad for the "site" shot. */
    site?: { lat: number; lon: number } | null
    /** A satellite the camera follows while its card is open. */
    focus?: number | null
    hover?: number | null
    /** Satellites labelled on the globe, such as the list on screen. */
    spot?: { id: number; label: string }[]
    /** False while the preloader is up; the camera falls in from far out when it turns true. */
    arrive?: boolean
    onHover?: (id: number | null) => void
    onPick?: (id: number) => void
}

export default function Globe(props: GlobeProps & { onReady?: () => void }) {
    const { onReady, ...rest } = props
    return (
        <Canvas
            dpr={[1, 2]}
            camera={{ position: [0, 1.4, 4.4], fov: 35, near: 0.01, far: 200 }}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
            onCreated={() => onReady?.()}
            style={{ touchAction: "pan-y" }}
            aria-label="3D globe of the Earth with every tracked satellite, moving in real time"
            role="img"
        >
            <Scene {...rest} />
        </Canvas>
    )
}
