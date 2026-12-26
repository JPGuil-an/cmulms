/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Moodle-style primary blue (the CMU name stays; only the palette follows the Moodle look).
        brand: { 50: '#e8f1fa', 100: '#cfe2f3', 200: '#a6c9ea', 500: '#1a7bd1', 600: '#0f6cbf', 700: '#0b5ba3', 800: '#0a4b85', 900: '#083a66' },
        ink: '#1d2125',
        page: '#f5f6f8',
        line: '#dee2e6',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', '"Noto Sans"', 'sans-serif'],
      },
      boxShadow: {
        nav: '0 2px 4px rgba(0,0,0,.08)',
      },
    },
  },
  plugins: [],
};
