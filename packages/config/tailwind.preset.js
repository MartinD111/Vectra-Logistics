// Shared Tailwind preset for all Vectra apps. Apps extend this via `presets`
// and only need to declare their own `content` globs. Keeps the design system
// (brand green, dark palette, shadows, animations) defined in one place.

// ---- vx design system (phase 97.1) ----
// Values are plain var() strings, so Tailwind opacity suffixes (bg-vx-accent/20) do NOT work and
// are forbidden; translucent variants are explicit tokens (accent-soft, st-*-bg, risk-*-bg).
// Keyframe names must stay equal to the @keyframes names in packages/ui/src/vx/tokens.css
// (enforced by packages/ui/src/vx/preset.test.ts). No plugin is added: .vx-touch stays a plain
// class in tokens.css.
const v = (name) => 'var(--vx-' + name + ')';
const VX_BASE = [
  'canvas', 'surface', 'surface-2', 'ink', 'ink-2', 'ink-3', 'line', 'line-strong',
  'accent', 'accent-fg', 'accent-soft', 'danger', 'danger-fg', 'scrim',
];
const VX_STATUS = ['open', 'assigned', 'transit', 'exception', 'delivered'];
const VX_RISK = ['g', 'a', 'r'];
const VX_PARTS = ['fg', 'bg', 'dot'];
const VX_NAMES = [
  ...VX_BASE,
  ...VX_STATUS.flatMap((k) => VX_PARTS.map((p) => 'st-' + k + '-' + p)),
  ...VX_RISK.flatMap((k) => VX_PARTS.map((p) => 'risk-' + k + '-' + p)),
];
const VX_COLORS = Object.fromEntries(VX_NAMES.map((name) => [name, v(name)]));
const VX_EASE = 'cubic-bezier(.2,0,0,1)';

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
          300: '#86efac',
          400: '#4ade80',
          500: '#22c55e',
          600: '#16a34a',
          700: '#15803d',
          800: '#166534',
          900: '#14532d',
          950: '#052e16',
        },
        dark: {
          bg: '#0f172a',
          card: '#1e293b',
          border: '#334155',
        },
        vx: VX_COLORS,
      },
      fontFamily: {
        sans: ['var(--font-geist-sans)', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: {
        'vx-body': ['14px', { lineHeight: '1.5', letterSpacing: '0' }],
        'vx-label': ['12px', { lineHeight: '1.35', letterSpacing: '0.02em' }],
        'vx-heading': ['16px', { lineHeight: '1.3', letterSpacing: '-0.01em' }],
        'vx-display': ['24px', { lineHeight: '1.2', letterSpacing: '-0.02em' }],
      },
      borderRadius: {
        'vx-sm': 'var(--vx-r-sm)',
        'vx-md': 'var(--vx-r-md)',
        'vx-lg': 'var(--vx-r-lg)',
        'vx-xl': 'var(--vx-r-xl)',
        'vx-full': 'var(--vx-r-full)',
      },
      boxShadow: {
        soft: '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
        'dark-soft': '0 4px 20px -2px rgba(0, 0, 0, 0.3)',
        'vx-1': 'var(--vx-sh-1)',
        'vx-2': 'var(--vx-sh-2)',
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.4s ease-out',
        'vx-fade-in': 'vxFadeIn 150ms ' + VX_EASE + ' both',
        'vx-slide-up': 'vxSlideUp 200ms ' + VX_EASE + ' both',
        'vx-slide-in-right': 'vxSlideInRight 240ms ' + VX_EASE + ' both',
        'vx-scale-in': 'vxScaleIn 180ms ' + VX_EASE + ' both',
        'vx-sheet-up': 'vxSheetUp 240ms ' + VX_EASE + ' both',
        'vx-pulse': 'vxPulse 1.6s ease-in-out infinite',
        'vx-shimmer': 'vxShimmer 1.4s linear infinite',
        'vx-spin': 'vxSpin 0.8s linear infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        vxFadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        vxSlideUp: {
          '0%': { transform: 'translateY(8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        vxSlideInRight: {
          '0%': { transform: 'translateX(24px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        vxScaleIn: {
          '0%': { transform: 'scale(0.98)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        vxPulse: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.5', transform: 'scale(0.85)' },
        },
        vxShimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        vxSheetUp: {
          '0%': { transform: 'translateY(100%)' },
          '100%': { transform: 'translateY(0)' },
        },
        vxSpin: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
      },
    },
  },
  plugins: [],
};
