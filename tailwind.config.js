import typography from '@tailwindcss/typography';
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // warm paper-and-ink neutrals (replace Tailwind's cool slate everywhere)
        slate: {
          50: '#faf8f5', 100: '#f3efe9', 200: '#e7e1d8', 300: '#d4ccc0', 400: '#a69d91',
          500: '#7b7369', 600: '#5d564e', 700: '#46403a', 800: '#2d2925', 900: '#1d1a17', 950: '#131110',
        },
        // rosewood accent
        brand: {
          50: '#fbf5f5', 100: '#f5e6e8', 200: '#eacbd0', 300: '#dba5ae', 400: '#c47885',
          500: '#ab5668', 600: '#914254', 700: '#793646', 800: '#642e3b', 900: '#542934', 950: '#2f1319',
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Fraunces', 'ui-serif', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(29,26,23,0.04), 0 10px 30px -14px rgba(29,26,23,0.12)',
        lift: '0 2px 4px rgba(29,26,23,0.05), 0 18px 40px -16px rgba(29,26,23,0.22)',
      },
    },
  },
  plugins: [typography],
};
