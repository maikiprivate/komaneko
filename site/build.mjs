// site/ の公開用のファイルを _site/ に作る（GitHub Pages のワークフローと、手元の確認で使う）
//
//   node site/build.mjs        → リポジトリのルートに _site/ ができる
//
// ページの中の【 】（config.json の placeholder）を、config.json の value に置き換える。
// value が空なら【 】のまま。contactEmail は mailto のリンクにする。

import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const siteDir = dirname(fileURLToPath(import.meta.url))
const outDir = join(siteDir, '..', '_site')

// 公開しないファイル
const PRIVATE_FILES = new Set(['build.mjs', 'config.json', 'README.md'])

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const { placeholders } = JSON.parse(readFileSync(join(siteDir, 'config.json'), 'utf8'))

const replacements = Object.entries(placeholders).map(([name, { placeholder, value }]) => {
  const v = value.trim()
  if (!v) return [placeholder, placeholder]
  if (name === 'contactEmail') {
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v)) {
      throw new Error(`contactEmail がメールアドレスの形ではありません: ${v}`)
    }
    const e = escapeHtml(v)
    return [placeholder, `<a href="mailto:${e}">${e}</a>`]
  }
  return [placeholder, escapeHtml(v)]
})

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

for (const entry of readdirSync(siteDir, { withFileTypes: true })) {
  if (PRIVATE_FILES.has(entry.name)) continue
  const from = join(siteDir, entry.name)
  const to = join(outDir, entry.name)
  if (entry.isFile() && entry.name.endsWith('.html')) {
    let html = readFileSync(from, 'utf8')
    for (const [placeholder, replacement] of replacements) {
      html = html.split(placeholder).join(replacement)
    }
    writeFileSync(to, html)
  } else {
    cpSync(from, to, { recursive: true })
  }
}

const left = replacements.filter(([p, r]) => p === r).map(([p]) => p)
console.log(`_site/ を作りました${left.length ? `（まだ埋まっていない: ${left.join(' ')}）` : ''}`)
