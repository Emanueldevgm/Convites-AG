/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        wine: {
          DEFAULT: '#7A1F2B',
          dark: '#5A1320',
          deeper: '#3E0B14',
          light: '#A03A47',
          50: '#FBF2F2',
          100: '#F5E2E3',
          200: '#EBC6C8',
        },
        gold: {
          DEFAULT: '#B58B3A',
          light: '#D8B76C',
          pale: '#F3E6C8',
          dark: '#8A6826',
          50: '#FBF6EA',
        },
        cream: {
          DEFAULT: '#FAF5EC',
          dark: '#F2E9D9',
          deeper: '#E9DCC6',
        },
        ink: {
          DEFAULT: '#2C221D',
          soft: '#54463D',
          muted: '#857467',
        },
        line: '#E7DBC9',
        success: {
          DEFAULT: '#2E7D5B',
          50: '#ECF6F1',
          100: '#D4EBE0',
        },
        danger: {
          DEFAULT: '#B3261E',
          50: '#FBEDEC',
          100: '#F6D8D5',
        },
        warn: {
          DEFAULT: '#B4711A',
          50: '#FBF3E6',
          100: '#F5E3C6',
        },
        info: {
          DEFAULT: '#35688A',
          50: '#EDF4F8',
          100: '#D6E6F0',
        },
      },
      fontFamily: {
        sans: ['"Jost"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['"Cormorant Garamond"', '"Playfair Display"', 'Georgia', 'serif'],
        script: ['"Great Vibes"', 'cursive'],
        classic: ['"Old Standard TT"', 'Georgia', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(44, 34, 29, 0.04), 0 8px 24px -12px rgba(44, 34, 29, 0.14)',
        lift: '0 18px 40px -18px rgba(90, 19, 32, 0.35)',
        gold: '0 10px 30px -12px rgba(181, 139, 58, 0.55)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(24px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.25s ease-out both',
        'slide-up': 'slide-up 0.3s cubic-bezier(0.22, 1, 0.36, 1) both',
        'slide-in-right': 'slide-in-right 0.3s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
}
