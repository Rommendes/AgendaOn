/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    './componentes/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    container: {
      center: true,
    },
    extend: {
      colors: {
        // IDENTIDADE VISUAL AGENDAON
        primary: '#304FFE',
        secondary: '#F36C21',

        // FUNDOS E SUPERFÍCIES
        background: '#F3F6FF',
        surface: '#FFFFFF',

        // CORES AUXILIARES
        'primary-light': '#EEF0FF',
        'primary-soft': '#E4E9FF',
        'border-card': '#E0E4EF',
        'border-divider': '#DDE3F2',

        // CORES EXISTENTES
        alternativo: '#4A9CE0',
        alternativoClaro: '#F6F6F6',

        // CORES SEMÂNTICAS
        success: '#16A34A',
        warning: '#EAB308',
        danger: '#DC2626',

        // CORES COMPLEMENTARES
        cinza: '#2F3136',
        cinzaClaro: '#b4b4b6',
        azulClaro: '#A6E9FF',
        borderLight: 'rgba(128, 128, 128, 0.3)',

        inputs: 'rgba(128, 128, 128, 0.3)',
      },

      fontFamily: {
        Poppins: ['Poppins', 'sans-serif'],
      },
      screens: {
        sm: '480px',
        md: '768px',
        lg: '976px',
        xl: '1440px',
      },
    },
  },
  plugins: [],
};
