/**
 * 参考棋譜の取り込みスクリプトが、手元（localhost）の DB にだけ書くための確かめ
 */

/** 手元の DB か（localhost・127.0.0.1・::1） */
export function isLocalDatabaseUrl(url: string | undefined): boolean {
  if (!url) return false
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1'
  } catch {
    return false
  }
}
