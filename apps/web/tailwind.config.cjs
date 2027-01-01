/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
    '../lab/src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        vito: {
          canvas: '#0b1120',
          surface: '#111827',
          elevated: '#1e293b',
          accent: '#0ea5e9',
          focus: '#38bdf8',
        },
      },
    },
  },
  plugins: [],
};
