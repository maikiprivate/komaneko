import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify'
import { reportError } from '../monitoring/errorReporter.js'
import { AppError } from './AppError.js'
import type { ErrorCode } from './errorCodes.js'
import { ErrorCodes } from './errorCodes.js'

/**
 * Fastify（本文の読み取りなど）が投げる既知のエラーコードと、返すエラーコードの対応。
 * ここにないものでも statusCode が 4xx なら、その状態のまま返す（500 にしない）
 */
const FASTIFY_ERROR_CODES: Record<string, ErrorCode> = {
  FST_ERR_CTP_INVALID_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  FST_ERR_CTP_BODY_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  FST_ERR_CTP_INVALID_JSON_BODY: 'INVALID_JSON',
  FST_ERR_CTP_EMPTY_JSON_BODY: 'INVALID_JSON',
}

/** 状態コードだけ分かっているときの、エラーコードの決め方 */
function errorCodeForStatus(status: number): ErrorCode {
  switch (status) {
    case 404:
      return 'ROUTE_NOT_FOUND'
    case 413:
      return 'PAYLOAD_TOO_LARGE'
    case 415:
      return 'UNSUPPORTED_MEDIA_TYPE'
    case 429:
      return 'RATE_LIMITED'
    default:
      return 'BAD_REQUEST'
  }
}

export function errorHandler(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  // AppError の場合
  if (error instanceof AppError) {
    request.log.warn({ err: error, code: error.code }, 'Application error')
    return reply.status(error.statusCode).send({
      error: error.toJSON(),
    })
  }

  // バリデーションエラー（Fastify/Zod）
  if (error.validation) {
    request.log.warn({ err: error }, 'Validation error')
    return reply.status(400).send({
      error: {
        code: 'INVALID_INPUT',
        message: '入力が不正です',
        details: error.validation,
      },
    })
  }

  // Fastify の既知のエラー（本文の形式・大きさ・JSON の読み取りなど）は、その状態コードで返す。
  // JSON が壊れているときの SyntaxError も statusCode 400 がついてくる
  const status = error.statusCode
  if (typeof status === 'number' && status >= 400 && status < 500) {
    const code = (error.code && FASTIFY_ERROR_CODES[error.code]) || errorCodeForStatus(status)
    const finalCode: ErrorCode = error instanceof SyntaxError ? 'INVALID_JSON' : code
    request.log.warn({ err: error, code: finalCode }, 'Client error')
    return reply.status(status).send({
      error: {
        code: finalCode,
        message: ErrorCodes[finalCode].message,
      },
    })
  }

  // その他のエラー（予期しないエラー）
  request.log.error({ err: error }, 'Unexpected error')
  reportError(error, {
    method: request.method,
    route: request.routeOptions?.url,
    requestId: request.id,
  })
  return reply.status(500).send({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'サーバーエラーが発生しました',
    },
  })
}
