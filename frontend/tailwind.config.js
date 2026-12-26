/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope', 'system-ui', 'sans-serif'],
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
      },
      colors: {
        velvet: {
          950: '#0b0711',
          900: '#130c1c',
          800: '#1d122b',
          700: '#2a1a3d',
        },
      },
      keyframes: {
        fadeSlide: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        haloPulse: {
          '0%, 100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '0.9', transform: 'scale(1.04)' },
        },
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-4px)' },
        },
      },
      animation: {
        'fade-slide': 'fadeSlide 0.28s ease-out both',
        'halo-pulse': 'haloPulse 3.2s ease-in-out infinite',
        'float-slow': 'floatSlow 4.5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
