import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// إعدادات Vite الخاصة بالمشروع
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
  },
  build: {
    rollupOptions: {
      output: {
        // فصل المكتبات الكبيرة في ملفات مستقلة — تبقى مخزّنة في المتصفح
        // بين التحديثات لأن محتواها لا يتغير مع كل نشر
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
})
