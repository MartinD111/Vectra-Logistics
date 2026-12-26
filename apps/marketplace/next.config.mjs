import { fileURLToPath } from 'url'
import path from 'path'

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  outputFileTracingRoot: repoRoot,
  transpilePackages: ['@vectra/ui', '@vectra/auth', '@vectra/api-client', '@vectra/types', '@vectra/data', 'geist'],
  typescript: {
    ignoreBuildErrors: false,
  },
}

export default nextConfig
