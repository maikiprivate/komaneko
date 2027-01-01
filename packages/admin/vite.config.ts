import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** アプリ（packages/app）の場所。アプリのコードの中の `@/` はここを指す */
const appDir = fileURLToPath(new URL('../app/', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    // 「駒塾を解いて確かめる」はアプリの useLessonGame などをそのまま読み込む（packages/app/hooks・lib）。
    // アプリのコードは `@/` で自分の中を指すので、ここで packages/app に向ける（管理画面のコードは `@/` を使わない）
    alias: [{ find: /^@\//, replacement: appDir }],
    // アプリのフックが packages/app の React（別の版）を読まないように、React は管理画面のものを1つだけ使う
    dedupe: ['react', 'react-dom'],
  },
})
