/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        desktop: '1100px',
      },
      colors: {
        navy: {
          50:  '#f0f4ff',
          100: '#dbe4ff',
          200: '#bfcfff',
          300: '#93aeff',
          400: '#6185ff',
          500: '#3b5bdb',
          600: '#2d47c9',
          700: '#2338a8',
          800: '#1a2b88',
          900: '#101c6b',
          950: '#080e3d',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
