/**
 * ゲスト（ログインせずに始めた人）の印。ユーザーの一覧・中身で使う
 */

export function GuestBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block whitespace-nowrap px-1.5 py-0.5 text-[10px] rounded bg-amber-100 text-amber-800 border border-amber-200 ${className}`}
      title="ログインせずに始めた人（メール・パスワードなし）"
    >
      ゲスト
    </span>
  )
}
