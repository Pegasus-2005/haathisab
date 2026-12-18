/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        agri: {
          deep: '#1b4332',
          forest: '#2d6a4f',
          light: '#f8fafc',
          leaf: '#40916c',
          mint: '#52b788',
          pale: '#d8f3dc',
        }
      }
    },
  },
  plugins: [],
}
