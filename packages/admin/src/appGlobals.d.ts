/**
 * アプリ（packages/app）のコードを読み込むときに要る、アプリ（React Native）の全体の名前
 *
 * 管理画面では定義しない（typeof で確かめてから使うので、ないときは開発用の警告を出さないだけ）。
 */
declare const __DEV__: boolean | undefined
