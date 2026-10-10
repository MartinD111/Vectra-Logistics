import type { Config } from 'tailwindcss'
import sharedPreset from '@vectra/config/tailwind.preset.js'

const config: Config = {
  presets: [sharedPreset as Partial<Config>],
  darkMode: 'class', // Enable dark mode toggling via class approach
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    // Shared UI packages so their Tailwind classes are generated too.
    '../../packages/ui/src/**/*.{js,ts,jsx,tsx}',
    '../../packages/auth/src/**/*.{js,ts,jsx,tsx}',
    '../../packages/data/src/**/*.{js,ts,jsx,tsx}',
  ],
  plugins: [],
}
export default config
