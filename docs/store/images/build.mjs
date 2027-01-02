// ストア用の縦型画像（1320×2868、透明なし）を作る。
//   node docs/store/images/build.mjs
// slides.mjs の中身を HTML にして、ヘッドレスの Chrome で撮る。
// できた画像は out/、全部を並べた縮小の一覧は out/overview.png。
// Chrome の場所は CHROME で変えられる。
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { slides } from './slides.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../..')
const outDir = join(here, 'out')
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const W = 1320
const H = 2868

// アプリと同じ書体（Zen Maru Gothic）と色（packages/app/constants/Colors.ts）
const appRequire = createRequire(join(root, 'packages/app/package.json'))
const font = (name) =>
  pathToFileURL(
    appRequire.resolve(`@expo-google-fonts/zen-maru-gothic/${name}/ZenMaruGothic_${name}.ttf`),
  ).href
const color = {
  orange: '#E8691E',
  orangeInk: '#B4520F',
  orangeSoft: '#FFE7D1',
  cream: '#FFF7EC',
  line: '#F0E0C8',
  ink: '#4A2E1F',
  inkSub: '#7D5D47',
}
const character = (name) =>
  pathToFileURL(join(root, `packages/app/assets/images/character/${name}.png`)).href

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const titleHtml = (t) =>
  escape(t)
    .replace(/\{(.+?)\}/g, '<em>$1</em>')
    .replace(/\n/g, '<br>')

// スマホの枠（絵で描いたもの。実在の製品の写真は使わない）
const SCREEN_W = 940
const SCREEN_H = Math.round((SCREEN_W * H) / W) // 撮った画面と同じ縦横比
const BEZEL = 26

function slideHtml(s) {
  const peek = s.character ? `<img class="peek" src="${character(s.character)}" alt="">` : ''
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8">
<style>
@font-face { font-family: Zen; font-weight: 700; src: url(${font('700Bold')}); }
@font-face { font-family: Zen; font-weight: 900; src: url(${font('900Black')}); }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: ${W}px; height: ${H}px; overflow: hidden; }
body {
  font-family: Zen, sans-serif; color: ${color.ink};
  background:
    radial-gradient(circle at 12% 6%, ${color.orangeSoft} 0 220px, transparent 221px),
    radial-gradient(circle at 96% 30%, #FFEBD6 0 180px, transparent 181px),
    radial-gradient(circle at 0% 88%, #FFEBD6 0 260px, transparent 261px),
    linear-gradient(180deg, ${color.cream} 0%, #FFEFD9 100%);
  position: relative;
}
.head { position: absolute; top: 150px; left: 0; right: 0; text-align: center; }
h1 { font-weight: 900; font-size: 104px; line-height: 1.32; letter-spacing: 0.02em; }
h1 em { font-style: normal; color: ${color.orange}; }
p { margin-top: 36px; font-weight: 700; font-size: 48px; color: ${color.inkSub}; letter-spacing: 0.03em; }
.phone {
  position: absolute; left: ${(W - SCREEN_W) / 2 - BEZEL}px; top: 690px;
  width: ${SCREEN_W + BEZEL * 2}px; height: ${SCREEN_H + BEZEL * 2}px;
  padding: ${BEZEL}px; border-radius: 150px; background: #2B1C13;
  box-shadow: 0 40px 90px rgba(74, 46, 31, 0.28), inset 0 0 0 5px #4A3426;
}
.phone img.screen { display: block; width: ${SCREEN_W}px; height: ${SCREEN_H}px; border-radius: 124px; }
.peek { position: absolute; width: 250px; right: 78px; top: 520px; z-index: 2; }
</style></head>
<body>
  <div class="head"><h1 style="font-size: ${s.size ?? 104}px">${titleHtml(s.title)}</h1><p>${escape(s.sub)}</p></div>
  ${peek}
  <div class="phone"><img class="screen" src="${pathToFileURL(join(here, 'screens', s.screen)).href}" alt=""></div>
</body></html>`
}

function overviewHtml(files) {
  const cols = files.map((f) => `<img src="${pathToFileURL(join(outDir, f)).href}">`).join('')
  return `<!DOCTYPE html><html><head><style>
* { margin: 0; padding: 0; }
body { background: #E9DFD3; display: flex; gap: 24px; padding: 24px; }
img { width: 330px; height: ${Math.round((330 * H) / W)}px; display: block; }
</style></head><body>${cols}</body></html>`
}

function shoot(html, out, width, height, work) {
  const page = join(work, 'page.html')
  writeFileSync(page, html)
  execFileSync(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--allow-file-access-from-files',
      '--default-background-color=FFFFFFFF',
      `--user-data-dir=${join(work, 'profile')}`,
      `--window-size=${width},${height}`,
      '--virtual-time-budget=3000',
      `--screenshot=${out}`,
      pathToFileURL(page).href,
    ],
    { stdio: 'ignore' },
  )
  // App Store は透明を受け付けない。macOS の sips でアルファを落とす
  removeAlpha(out)
}

function removeAlpha(file) {
  const tmp = `${file}.bmp`
  // 一度 BMP（アルファなし）に書いてから PNG に戻す
  execFileSync('sips', ['-s', 'format', 'bmp', file, '--out', tmp], { stdio: 'ignore' })
  execFileSync('sips', ['-s', 'format', 'png', tmp, '--out', file], { stdio: 'ignore' })
  rmSync(tmp)
}

mkdirSync(outDir, { recursive: true })
const work = mkdtempSync(join(tmpdir(), 'komaneko-store-'))
try {
  for (const s of slides) {
    shoot(slideHtml(s), join(outDir, s.file), W, H, work)
    console.log(join(outDir, s.file))
  }
  const files = slides.map((s) => s.file)
  const ow = 24 + files.length * (330 + 24)
  const oh = 48 + Math.round((330 * H) / W)
  shoot(overviewHtml(files), join(outDir, 'overview.png'), ow, oh, work)
  console.log(join(outDir, 'overview.png'))
} finally {
  rmSync(work, { recursive: true, force: true })
}
