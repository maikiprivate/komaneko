/**
 * 参考棋譜（管理画面の「参考棋譜」）を使えるか
 *
 * 参考棋譜は手元だけで使う（本番には置かない。docs/designs/kifu-collection.md）。
 * 参考棋譜の DB（KIFU_DATABASE_URL）があり、本番（NODE_ENV=production、または Fly の上）でないときだけ、API を出す。
 */
export function isKifuEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.KIFU_DATABASE_URL) && env.NODE_ENV !== 'production' && !env.FLY_APP_NAME
}
