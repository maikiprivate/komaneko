// react-test-renderer（devDependencies に入っている）の型。テストで使うところだけ
declare module 'react-test-renderer' {
  import type { ReactElement } from 'react'

  export function act(callback: () => void): void
  export function act(callback: () => Promise<void>): Promise<void>
  export function create(element: ReactElement): { unmount(): void }
}
