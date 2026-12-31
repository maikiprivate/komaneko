/**
 * 駒の画像を先に読み込む
 *
 * Expo Go（開発中）では、require した画像は Metro から HTTP で取ってくる。Metro は
 * Cache-Control: no-store を返すので、端末は画像をキャッシュせず、駒が新しく描かれる
 * たび（指した駒が動いた先のマスなど）に LAN 越しに取り直す。そのため駒が少し遅れて出る。
 *
 * expo-asset で先にダウンロードしておくと、require した画像の参照先が端末の中の
 * ファイルに変わり、取り直しがなくなる。ストアのアプリでは画像はもともとアプリの中に
 * あるので、ここはすぐ終わる。
 *
 * 失敗しても画面は出す（画像はふだんどおり読み込まれる）ので、エラーは投げない。
 * 回線が遅くてスプラッシュが長く残らないように、timeoutMs で待つのをやめる
 * （ダウンロードはそのまま続き、終わった画像から端末の中のファイルを使う）。
 */

import { Asset } from 'expo-asset'

import { PIECE_IMAGES } from './pieceImages'

/** 先読みを待つ長さの上限（ミリ秒） */
export const PRELOAD_TIMEOUT_MS = 3000

export async function preloadPieceImages(timeoutMs = PRELOAD_TIMEOUT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs)
  })
  const load = Asset.loadAsync(Object.values(PIECE_IMAGES) as number[]).then(
    () => undefined,
    // 読み込めなくても表示はできる（遅くなるだけ）
    () => undefined,
  )
  await Promise.race([load, timeout])
  clearTimeout(timer)
}
