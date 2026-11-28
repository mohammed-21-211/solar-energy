/** @type {import('tailwindcss').Config} */

// لون من متغير CSS بصيغة "R G B" مع دعم الشفافية (bg-paper/80)
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // كل الألوان من متغيرات CSS (src/styles/tokens.css) — تعمل في الوضعين وقابلة للتخصيص
      colors: {
        // ===== الأسماء الدلالية (استخدمها في أي كود جديد) =====
        bg:       v('bg'),
        surface:  v('surface'),
        fg:       { DEFAULT: v('fg'), muted: v('fg-muted') },
        line:     v('border'),
        primary: { 50: v('primary-50'), 100: v('primary-100'), 200: v('primary-200'), 300: v('primary-300'), 400: v('primary-400'), 500: v('primary-500'), 600: v('primary-600'), 700: v('primary-700'), 800: v('primary-800'), 900: v('primary-900') },
        accent: { 50: v('accent-50'), 100: v('accent-100'), 200: v('accent-200'), 300: v('accent-300'), 400: v('accent-400'), 500: v('accent-500'), 600: v('accent-600'), 700: v('accent-700'), 800: v('accent-800'), 900: v('accent-900') },
        neutral: { 50: v('neutral-50'), 100: v('neutral-100'), 200: v('neutral-200'), 300: v('neutral-300'), 400: v('neutral-400'), 500: v('neutral-500'), 600: v('neutral-600'), 700: v('neutral-700'), 800: v('neutral-800'), 900: v('neutral-900') },
        success: { 50: v('success-50'), 100: v('success-100'), 200: v('success-200'), 300: v('success-300'), 400: v('success-400'), 500: v('success-500'), 600: v('success-600'), 700: v('success-700'), 800: v('success-800'), 900: v('success-900') },
        warning: { 50: v('warning-50'), 100: v('warning-100'), 200: v('warning-200'), 300: v('warning-300'), 400: v('warning-400'), 500: v('warning-500'), 600: v('warning-600'), 700: v('warning-700'), 800: v('warning-800'), 900: v('warning-900') },
        danger: { 50: v('danger-50'), 100: v('danger-100'), 200: v('danger-200'), 300: v('danger-300'), 400: v('danger-400'), 500: v('danger-500'), 600: v('danger-600'), 700: v('danger-700'), 800: v('danger-800'), 900: v('danger-900') },
        info: { 50: v('info-50'), 100: v('info-100'), 200: v('info-200'), 300: v('info-300'), 400: v('info-400'), 500: v('info-500'), 600: v('info-600'), 700: v('info-700'), 800: v('info-800'), 900: v('info-900') },

        // ===== أسماء قديمة — مربوطة بالهوية الجديدة مؤقتاً، تُزال مع إعادة بناء الصفحات (R2/R3) =====
        paper: v('bg'),
        ivory: v('surface'),
        ink:   v('fg'),
        muted: v('fg-muted'),
        sun: { 50: v('primary-50'), 100: v('primary-100'), 200: v('primary-200'), 300: v('primary-300'), 400: v('primary-400'), 500: v('primary-500'), 600: v('primary-600'), 700: v('primary-700'), 800: v('primary-800'), 900: v('primary-900') },
        sunset: { 50: v('accent-50'), 100: v('accent-100'), 200: v('accent-200'), 300: v('accent-300'), 400: v('accent-400'), 500: v('accent-500'), 600: v('accent-600'), 700: v('accent-700'), 800: v('accent-800'), 900: v('accent-900') },
        sand: { 50: v('neutral-50'), 100: v('neutral-100'), 200: v('neutral-200'), 300: v('neutral-300'), 400: v('neutral-400'), 500: v('neutral-500'), 600: v('neutral-600'), 700: v('neutral-700'), 800: v('neutral-800'), 900: v('neutral-900') },
        leaf: { 50: v('success-50'), 100: v('success-100'), 200: v('success-200'), 300: v('success-300'), 400: v('success-400'), 500: v('success-500'), 600: v('success-600'), 700: v('success-700'), 800: v('success-800'), 900: v('success-900') },
        sky2: { 50: v('info-50'), 100: v('info-100'), 200: v('info-200'), 300: v('info-300'), 400: v('info-400'), 500: v('info-500'), 600: v('info-600'), 700: v('info-700'), 800: v('info-800'), 900: v('info-900') },
        red: { 50: v('danger-50'), 100: v('danger-100'), 200: v('danger-200'), 300: v('danger-300'), 400: v('danger-400'), 500: v('danger-500'), 600: v('danger-600'), 700: v('danger-700'), 800: v('danger-800'), 900: v('danger-900') },
      },

      fontFamily: {
        // خط واحد للمنتج كاملاً. cairo و serif أسماء قديمة تُوجَّه إلى Tajawal
        // إلى أن تُزال من الصفحات (R2/R3)
        sans:    ['Tajawal', 'system-ui', 'sans-serif'],
        tajawal: ['Tajawal', 'system-ui', 'sans-serif'],
        cairo:   ['Tajawal', 'system-ui', 'sans-serif'],
        serif:   ['Tajawal', 'system-ui', 'sans-serif'],
        mono:    ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },

      // التباعد بين الحروف يكسر اتصال الحروف العربية — نعطّل الأصناف الموسّعة
      // (ما زالت مستخدمة في صفحات قديمة تُعاد كتابتها في R2/R3)
      letterSpacing: { wide: '0', wider: '0', widest: '0' },

      boxShadow: {
        // فقط: ring (إطار) و whisper (همس)
        'ring-ink':    '0 0 0 1px rgb(var(--c-fg) / 0.08)',
        'ring-accent': '0 0 0 1px rgb(var(--c-primary-500) / 0.40)',
        'whisper':     '0 4px 24px rgb(var(--c-shadow) / 0.05)',
        'lift':        '0 12px 32px -8px rgb(var(--c-shadow) / 0.10)',
      },

      backgroundImage: {
        // تدرّج مُضبَط (للأقسام البطل فقط)
        'paper-warm': 'radial-gradient(ellipse 800px 400px at 70% -10%, rgb(var(--c-primary-50)) 0%, transparent 60%), radial-gradient(ellipse 600px 300px at 0% 100%, rgb(var(--c-accent-50)) 0%, transparent 50%), rgb(var(--c-bg))',
      },


      animation: {
        'fade-in':  'fadeIn 150ms ease-out',
        'slide-up': 'slideUp 200ms cubic-bezier(0.16, 1, 0.3, 1)',
        'spin-slow': 'spin 8s linear infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },

      maxWidth: {
        'content': '1200px',
      },
    },
  },
  plugins: [],
}
