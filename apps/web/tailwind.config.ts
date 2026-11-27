import type { Config } from 'tailwindcss';

/** Bảng màu doanh nghiệp (Phần 14): Navy Blue, White, Light Gray, Blue Accent. */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#0B2545', 50: '#EEF2F8', 100: '#D6E0EE', 600: '#13315C', 700: '#0F2A4E', 800: '#0B2545', 900: '#071A33' },
        accent: { DEFAULT: '#1D6FE0', 50: '#EAF2FE', 600: '#1D6FE0', 700: '#175AB8' },
        surface: '#F4F6F9',
      },
      fontFamily: { sans: ['Inter', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'] },
    },
  },
  plugins: [],
};
export default config;
