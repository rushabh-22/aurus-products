/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: 'class',
    content: [
        './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
        './src/components/**/*.{js,ts,jsx,tsx,mdx}',
        './src/app/**/*.{js,ts,jsx,tsx,mdx}',
        './src/**/*.{js,ts,jsx,tsx,mdx}',
    ],
    theme: {
        screens: {
            'sm': '480px',
            'md': '768px',
            'lg': '1024px',
            'xl': '1280px',
            '2xl': '1536px',
        },
        extend: {
            colors: {
                // Theme-aware colors using CSS variables
                primary: 'var(--primary)',
                'primary-dark': 'var(--primary-dark)',
                'primary-light': 'var(--primary-light)',
                secondary: 'var(--secondary)',


                'bg-newP': 'var(--newPBg)',
                'bg-newS': 'var(--newSBg)',

                
                // Text colors
                'text-primary': 'var(--text-primary)',
                'text-secondary': 'var(--text-secondary)',
                'text-tertiary': 'var(--text-tertiary)',
                
                // Background colors
                'bg-primary': 'var(--bg-primary)',
                'bg-secondary': 'var(--bg-secondary)',
                'bg-tertiary': 'var(--bg-tertiary)',
                'bg-main': 'var(--bg-main)',
                'bg-page': 'var(--bg-page)',

                
                // Border and input
                'border-color': 'var(--border-color)',
                'input-bg': 'var(--input-bg)',
                'input-border': 'var(--input-border)',
                'input-text': 'var(--input-text)',
                
                // Buttons
                'button-bg': 'var(--button-bg)',
                'button-text': 'var(--button-text)',
                'button-hover': 'var(--button-hover)',
                
                // Status colors
                success: 'var(--success)',
                'success-light': 'var(--success-light)',
                danger: 'var(--danger)',
                'danger-light': 'var(--danger-light)',
                warning: 'var(--warning)',
                'warning-light': 'var(--warning-light)',
                info: 'var(--info)',
                'info-light': 'var(--info-light)',
                
                // Financial green specific
                'financial-green': {
                    50: '#f0fdf4',
                    100: '#dcfce7',
                    200: '#bbf7d0',
                    300: '#86efac',
                    400: '#4ade80',
                    500: '#22c55e',
                    600: '#16a34a',
                    700: '#15803d',
                    800: '#166534',
                    900: '#145231',
                },
                
                // Cortus brand colors
                'cortus': {
                    gold: 'var(--cortus-gold)',
                    amber: 'var(--cortus-amber)',
                    orange: 'var(--cortus-orange)',
                    blue: 'var(--cortus-blue)',
                    teal: 'var(--cortus-teal)',
                },
            },
            backgroundImage: {
                'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
                'gradient-conic': 'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
                'navy-gradient': 'linear-gradient(135deg, #041526 0%, #061C39 50%, #0a2540 100%)',
                
            },
            boxShadow: {
                'theme': 'var(--box-shadow)',
            },
            borderColor: {
                'theme': 'var(--border-color)',
            },
        },
    },
    plugins: [],
}
