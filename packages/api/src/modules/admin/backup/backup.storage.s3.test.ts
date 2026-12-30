import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'

import { createStorageDriverFromEnv } from './backup.storage.js'
import { createS3StorageDriver } from './backup.storage.s3.js'

const s3 = mockClient(S3Client)
const driver = () => createS3StorageDriver({ bucket: 'test-bucket', client: new S3Client({}) })

beforeEach(() => {
  s3.reset()
})

describe('S3 のドライバー', () => {
  it('保存は backups/ の下に JSON で書く', async () => {
    s3.on(PutObjectCommand).resolves({})
    await driver().write('lesson-1.json', '{"a":1}')
    const input = s3.commandCalls(PutObjectCommand)[0]?.args[0].input
    expect(input).toMatchObject({
      Bucket: 'test-bucket',
      Key: 'backups/lesson-1.json',
      Body: '{"a":1}',
      ContentType: 'application/json',
    })
  })

  it('一覧は backups/ の .json だけを、ページをまたいで返す', async () => {
    const date = new Date('2026-12-30T00:00:00Z')
    s3.on(ListObjectsV2Command, { ContinuationToken: undefined })
      .resolves({
        IsTruncated: true,
        NextContinuationToken: 'next',
        Contents: [
          { Key: 'backups/lesson-1.json', Size: 10, LastModified: date },
          { Key: 'backups/memo.txt', Size: 1 },
        ],
      })
      .on(ListObjectsV2Command, { ContinuationToken: 'next' })
      .resolves({
        IsTruncated: false,
        Contents: [
          { Key: 'backups/tsumeshogi-2.json', Size: 20, LastModified: date },
          { Key: 'backups/sub/x.json', Size: 1 },
        ],
      })

    const files = await driver().list()
    expect(files).toEqual([
      { filename: 'lesson-1.json', type: 'lesson', size: 10, createdAt: date },
      { filename: 'tsumeshogi-2.json', type: 'tsumeshogi', size: 20, createdAt: date },
    ])
    expect(s3.commandCalls(ListObjectsV2Command)[0]?.args[0].input.Prefix).toBe('backups/')
  })

  it('読み込みは中身の文字列を返す', async () => {
    s3.on(GetObjectCommand, { Key: 'backups/lesson-1.json' }).resolves({
      Body: { transformToString: async () => '{"x":2}' },
    } as never)
    expect(await driver().read('lesson-1.json')).toBe('{"x":2}')
  })

  it('削除は backups/ の下のキーを消す', async () => {
    s3.on(DeleteObjectCommand).resolves({})
    await driver().remove('lesson-1.json')
    expect(s3.commandCalls(DeleteObjectCommand)[0]?.args[0].input).toEqual({
      Bucket: 'test-bucket',
      Key: 'backups/lesson-1.json',
    })
  })

  it('あるかどうか: あれば true、404 なら false、それ以外のエラーは投げる', async () => {
    s3.on(HeadObjectCommand, { Key: 'backups/a.json' }).resolves({})
    s3.on(HeadObjectCommand, { Key: 'backups/b.json' }).rejects(
      Object.assign(new Error('NotFound'), {
        name: 'NotFound',
        $metadata: { httpStatusCode: 404 },
      }),
    )
    s3.on(HeadObjectCommand, { Key: 'backups/c.json' }).rejects(
      Object.assign(new Error('Forbidden'), {
        name: 'Forbidden',
        $metadata: { httpStatusCode: 403 },
      }),
    )
    expect(await driver().exists('a.json')).toBe(true)
    expect(await driver().exists('b.json')).toBe(false)
    await expect(driver().exists('c.json')).rejects.toThrow('Forbidden')
  })
})

describe('createStorageDriverFromEnv（s3）', () => {
  it('BACKUP_STORAGE=s3 で BUCKET_NAME がなければ起動時にエラー', () => {
    expect(() => createStorageDriverFromEnv({ BACKUP_STORAGE: 's3' })).toThrow('BUCKET_NAME')
  })

  it('BACKUP_STORAGE=s3 と BUCKET_NAME で S3 に書く', async () => {
    s3.on(PutObjectCommand).resolves({})
    const d = createStorageDriverFromEnv({
      BACKUP_STORAGE: 's3',
      BUCKET_NAME: 'env-bucket',
      AWS_REGION: 'auto',
      AWS_ENDPOINT_URL_S3: 'https://fly.storage.tigris.dev',
    })
    await d.write('lesson-1.json', '{}')
    expect(s3.commandCalls(PutObjectCommand)[0]?.args[0].input.Bucket).toBe('env-bucket')
  })

  it('BACKUP_STORAGE がなければ、AWS_* や BUCKET_NAME があってもローカルに書く', async () => {
    const d = createStorageDriverFromEnv({ BUCKET_NAME: 'env-bucket', BACKUP_DIR: '/tmp/x' })
    s3.on(PutObjectCommand).rejects(new Error('S3 を使ってはいけない'))
    expect(await d.exists('nothing.json')).toBe(false)
    expect(s3.commandCalls(HeadObjectCommand)).toHaveLength(0)
  })
})
