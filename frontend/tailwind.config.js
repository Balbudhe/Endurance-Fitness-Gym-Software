/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['GeistSans', 'GeistSans Fallback', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#fbf8ef',
          100: '#f4ebd0',
          200: '#e6d39a',
          300: '#d4af37',
          400: '#c4a02e',
          500: '#8a6a16',
          600: '#735812',
          700: '#5c460e',
          800: '#45350b',
          900: '#2e2408',
        },
        ink: {
          950: '#09090b',
          900: '#121216',
          800: '#1c1c22',
          700: '#27272a',
        },
        champagne: {
          DEFAULT: '#D4AF37',
          muted: '#b8962e',
        },
      },
      borderRadius: {
        xl: '0.75rem',
        '2xl': '1rem',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'soft-glow': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(212, 175, 55, 0.35)' },
          '50%': { boxShadow: '0 0 0 10px rgba(212, 175, 55, 0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s ease-out both',
        'soft-glow': 'soft-glow 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
