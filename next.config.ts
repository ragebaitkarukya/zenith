import type { NextConfig } from "next"

const config: NextConfig = {
    reactStrictMode: true,
    transpilePackages: ["three"],
    webpack(cfg, { webpack, isServer }) {
        if (!isServer) {
            // satellite.js ships an optional WebAssembly runtime that reaches for Node's
            // "module" package. Zenith uses the plain JavaScript propagator, so stub it.
            cfg.plugins.push(
                new webpack.NormalModuleReplacementPlugin(/^node:/, (r: { request: string }) => {
                    r.request = r.request.replace(/^node:/, "")
                }),
            )
            cfg.resolve.fallback = { ...cfg.resolve.fallback, module: false, worker_threads: false, fs: false, path: false, url: false }
        }
        return cfg
    },
}

export default config
