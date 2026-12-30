import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  backupFileExists,
  createLocalStorageDriver,
  createStorageDriverFromEnv,
  deleteBackupFile,
  listBackupFiles,
  readBackupFile,
  readBackupFileContent,
  saveBackupFile,
  setBackupStorageDriver,
  validateFilename,
} from './backup.storage.js'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'komaneko-backup-'))
  setBackupStorageDriver(createLocalStorageDriver(dir))
})

afterEach(async () => {
  setBackupStorageDriver(undefined)
  await rm(dir, { recursive: true, force: true })
})

describe('バックアップの保存先（ローカル）', () => {
  it('保存・一覧・読み込み・削除ができる', async () => {
    await saveBackupFile('lesson-20261230-000000.json', { items: [1] })

    const files = await listBackupFiles()
    expect(files.map((f) => [f.filename, f.type])).toEqual([
      ['lesson-20261230-000000.json', 'lesson'],
    ])
    expect(await backupFileExists('lesson-20261230-000000.json')).toBe(true)
    expect(await readBackupFile('lesson-20261230-000000.json')).toEqual({ items: [1] })
    expect(await readBackupFileContent('lesson-20261230-000000.json')).toContain('"items"')

    await deleteBackupFile('lesson-20261230-000000.json')
    expect(await backupFileExists('lesson-20261230-000000.json')).toBe(false)
  })

  it('ないファイル・不正な名前は存在しない扱い', async () => {
    expect(await backupFileExists('nothing.json')).toBe(false)
    expect(await backupFileExists('../secret.json')).toBe(false)
  })

  it('不正なファイル名は保存しない', async () => {
    await expect(saveBackupFile('../x.json', {})).rejects.toThrow()
    await expect(saveBackupFile('x.txt', {})).rejects.toThrow()
  })
})

describe('validateFilename', () => {
  it('パス区切り・..・.json 以外を拒否する', () => {
    expect(() => validateFilename('a/b.json')).toThrow()
    expect(() => validateFilename('a\\b.json')).toThrow()
    expect(() => validateFilename('..json')).toThrow()
    expect(() => validateFilename('a.txt')).toThrow()
    expect(() => validateFilename('')).toThrow()
    expect(() => validateFilename('lesson-1.json')).not.toThrow()
  })
})

describe('createStorageDriverFromEnv', () => {
  it('BACKUP_DIR のディレクトリに保存する', async () => {
    const driver = createStorageDriverFromEnv({ BACKUP_DIR: dir })
    await driver.write('tsumeshogi-1.json', '{}')
    expect(await createLocalStorageDriver(dir).exists('tsumeshogi-1.json')).toBe(true)
  })

  it('知らない BACKUP_STORAGE はエラー', () => {
    expect(() => createStorageDriverFromEnv({ BACKUP_STORAGE: 'ftp' })).toThrow()
  })
})
