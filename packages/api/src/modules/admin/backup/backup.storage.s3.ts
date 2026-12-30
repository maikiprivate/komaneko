/**
 * バックアップの保存先: S3 互換のオブジェクトストレージ（本番は Fly の Tigris）
 *
 * `fly storage create` が次の secrets を入れる。SDK はこれを環境変数から読む:
 * AWS_ACCESS_KEY_ID・AWS_SECRET_ACCESS_KEY・AWS_ENDPOINT_URL_S3・AWS_REGION・BUCKET_NAME
 */

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

import type { BackupFileInfo, BackupStorageDriver } from './backup.storage.js'

/** バケットの中でバックアップを置く場所 */
export const S3_KEY_PREFIX = 'backups/'

export interface S3StorageOptions {
  bucket: string
  client: S3Client
  prefix?: string
}

function getBackupType(filename: string): BackupFileInfo['type'] {
  if (filename.startsWith('tsumeshogi-')) return 'tsumeshogi'
  if (filename.startsWith('lesson-')) return 'lesson'
  return 'unknown'
}

function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } }
  return e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404
}

export function createS3StorageDriver(options: S3StorageOptions): BackupStorageDriver {
  const { bucket, client } = options
  const prefix = options.prefix ?? S3_KEY_PREFIX
  const keyOf = (filename: string) => `${prefix}${filename}`

  return {
    async list() {
      const infos: BackupFileInfo[] = []
      let token: string | undefined
      do {
        const res = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        )
        for (const obj of res.Contents ?? []) {
          if (!obj.Key) continue
          const filename = obj.Key.slice(prefix.length)
          // 下の階層や .json 以外は一覧に出さない
          if (!filename.endsWith('.json') || filename.includes('/')) continue
          infos.push({
            filename,
            type: getBackupType(filename),
            size: obj.Size ?? 0,
            createdAt: obj.LastModified ?? new Date(0),
          })
        }
        token = res.IsTruncated ? res.NextContinuationToken : undefined
      } while (token)
      return infos
    },

    async write(filename, content) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: keyOf(filename),
          Body: content,
          ContentType: 'application/json',
        }),
      )
    },

    async read(filename) {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: keyOf(filename) }))
      if (!res.Body) throw new Error('バックアップファイルの中身が空です')
      return res.Body.transformToString('utf-8')
    },

    async remove(filename) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: keyOf(filename) }))
    },

    async exists(filename) {
      try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: keyOf(filename) }))
        return true
      } catch (err) {
        if (isNotFound(err)) return false
        throw err
      }
    },
  }
}

/**
 * 環境変数から S3 のドライバーを作る。BUCKET_NAME がなければエラー（起動時に止める）
 * 資格情報・エンドポイント・リージョンは SDK が AWS_* から読む
 */
export function createS3StorageDriverFromEnv(env: NodeJS.ProcessEnv): BackupStorageDriver {
  const bucket = env.BUCKET_NAME
  if (!bucket) {
    throw new Error('BACKUP_STORAGE=s3 には BUCKET_NAME が必要です')
  }
  const client = new S3Client({
    region: env.AWS_REGION || 'auto',
    ...(env.AWS_ENDPOINT_URL_S3 && { endpoint: env.AWS_ENDPOINT_URL_S3 }),
  })
  return createS3StorageDriver({ bucket, client })
}
