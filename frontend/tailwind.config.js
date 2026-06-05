/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{svelte,js,ts}'
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        anaconda: {
          green: '#43B02A',
          'green-dark': '#3A9A24',
          'green-light': '#4FC932'
        },
        dark: {
          bg: '#0D1117',
          surface: '#161B22',
          border: '#30363D',
          text: '#FFFFFF',
          'text-secondary': '#8B949E'
        },
        light: {
          bg: '#FFFFFF',
          surface: '#F6F8FA',
          border: '#E1E4E8',
          text: '#1A1A1A',
          'text-secondary': '#57606A'
        }
      }
    }
  },
  plugins: []
};
