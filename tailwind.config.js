/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: { DEFAULT: '#0A0A0F', deep: '#07070C', soft: '#111118' },
        card: { DEFAULT: '#15151E', raised: '#1A1A24', border: '#2A2A35' },
        ink: { DEFAULT: '#F4F4F5', dim: '#A1A1AA', muted: '#6B6B75' },
        accent: { DEFAULT: '#E11D74', soft: '#EC4899', deep: '#9D174D', glow: '#F472B6' },
        ok: '#10B981',
        warn: '#F59E0B',
        err: '#EF4444',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(225,29,116,0.45), 0 8px 32px -4px rgba(225,29,116,0.4)',
        card: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 24px 48px -24px rgba(0,0,0,0.6)',
      },
      keyframes: {
        fadeUp: {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        shake: {
          '0%,100%': { transform: 'translateX(0)' },
          '20%': { transform: 'translateX(-6px)' },
          '40%': { transform: 'translateX(6px)' },
          '60%': { transform: 'translateX(-4px)' },
          '80%': { transform: 'translateX(4px)' },
        },
        pulseGlow: {
          '0%,100%': { boxShadow: '0 0 0 0 rgba(225,29,116,0.55), 0 8px 32px -4px rgba(225,29,116,0.4)' },
          '50%': { boxShadow: '0 0 0 8px rgba(225,29,116,0), 0 8px 32px -4px rgba(225,29,116,0.55)' },
        },
        pulseAlert: {
          '0%,100%': { boxShadow: '0 0 0 0 rgba(239,68,68,0.4)' },
          '50%': { boxShadow: '0 0 0 6px rgba(239,68,68,0)' },
        },
        tickPop: {
          '0%': { transform: 'scale(1)' },
          '30%': { transform: 'scale(1.06)' },
          '100%': { transform: 'scale(1)' },
        },
        caret: { '50%': { opacity: '0' } },
      },
      animation: {
        'fade-up': 'fadeUp 380ms cubic-bezier(.2,.7,.2,1) both',
        'fade-in': 'fadeIn 280ms ease-out both',
        shake: 'shake 380ms cubic-bezier(.36,.07,.19,.97) both',
        'pulse-glow': 'pulseGlow 2.4s ease-in-out infinite',
        'pulse-alert': 'pulseAlert 1.6s ease-in-out infinite',
        tick: 'tickPop 260ms ease-out both',
      },
    },
  },
  plugins: [],
}
