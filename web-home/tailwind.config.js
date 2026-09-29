/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        page: {
          light: '#F9F9F7',
          dark: '#121212',
        },
        surface: {
          light: '#FFFFFF',
          dark: '#1E1E1E',
        },
        cream: {
          light: '#F5F3EE',
          dark: '#2A2A28',
        },
        muted: {
          light: '#6B6B6B',
          dark: '#A0A0A0',
        },
        ink: {
          light: '#1A1A1A',
          dark: '#F5F5F5',
        },
        teal: {
          start: '#41766a',
          end: '#7fbfad',
          accent: '#41766a',
          glow: '#7fbfad33',
        },
        brass: {
          light: '#E8C97A',
          DEFAULT: '#D4A853',
          dark: '#B8923A',
          text: '#3D2E0A',
        },
      },
      borderRadius: {
        '3xl': '1.5rem',
        '4xl': '2rem',
      },
      boxShadow: {
        card: '0 4px 24px rgba(0, 0, 0, 0.06)',
        'card-dark': '0 4px 24px rgba(0, 0, 0, 0.35)',
        hero: '0 8px 32px rgba(65, 118, 106, 0.25)',
        'hero-dark': '0 8px 32px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
