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
          canvas: '#040b16',
          surface: '#09172e',
          elevated: '#102b57',
          electric: '#0e7cff',
          cyan: '#3ce2ff',
          ice: '#f4f9ff',
          accent: '#ff2e54',
          focus: '#3ce2ff',
        },
      },
      fontFamily: {
        display: ['Anton', 'Impact', 'system-ui', 'sans-serif'],
        heading: ['Space Grotesk', 'system-ui', 'sans-serif'],
        sans: ['DM Sans', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
