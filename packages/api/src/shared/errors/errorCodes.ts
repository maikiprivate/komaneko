// エラーコード定義
// 新しいエラーはここに追加

export const ErrorCodes = {
  // ========== 認証・認可 ==========
  UNAUTHORIZED: { status: 401, message: '認証が必要です' },
  FORBIDDEN: { status: 403, message: '管理者権限が必要です' },
  SESSION_EXPIRED: { status: 401, message: 'セッションが期限切れです' },
  INVALID_TOKEN: { status: 401, message: 'トークンが無効です' },
  TOKEN_EXPIRED: { status: 401, message: 'トークンが期限切れです' },
  INVALID_CREDENTIALS: { status: 401, message: 'メールアドレスまたはパスワードが正しくありません' },
  EMAIL_ALREADY_EXISTS: { status: 409, message: 'このメールアドレスは既に使用されています' },
  USERNAME_ALREADY_EXISTS: { status: 409, message: 'このユーザー名は既に使用されています' },

  // ========== 設定 ==========
  MISSING_JWT_SECRET: { status: 500, message: 'JWT_SECRETが設定されていません' },

  // ========== バリデーション ==========
  INVALID_INPUT: { status: 400, message: '入力が不正です' },
  MISSING_REQUIRED_FIELD: { status: 400, message: '必須項目が入力されていません' },

  // ========== リクエスト（Fastify が本文を読む段階で返すもの） ==========
  BAD_REQUEST: { status: 400, message: 'リクエストが不正です' },
  INVALID_JSON: { status: 400, message: 'リクエストの本文が JSON として読めません' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'リクエストの本文が大きすぎます' },
  UNSUPPORTED_MEDIA_TYPE: {
    status: 415,
    message:
      'この形式（Content-Type）の本文には対応していません。application/json で送ってください',
  },
  RATE_LIMITED: {
    status: 429,
    message: 'リクエストが多すぎます。しばらくしてからもう一度お試しください',
  },
  ROUTE_NOT_FOUND: { status: 404, message: '指定された URL が見つかりません' },

  // ========== リソース ==========
  USER_NOT_FOUND: { status: 404, message: 'ユーザーが見つかりません' },
  LESSON_NOT_FOUND: { status: 404, message: 'レッスンが見つかりません' },
  TSUMESHOGI_NOT_FOUND: { status: 404, message: '詰将棋が見つかりません' },
  COURSE_NOT_FOUND: { status: 404, message: 'コースが見つかりません' },
  SECTION_NOT_FOUND: { status: 404, message: 'セクションが見つかりません' },
  PROBLEM_NOT_FOUND: { status: 404, message: '問題が見つかりません' },
  DAILY_PROBLEM_NOT_FOUND: { status: 404, message: '今日の1問が見つかりません' },
  DAILY_PROBLEM_UNAVAILABLE: { status: 404, message: '今日の1問を用意できませんでした' },
  FEEDBACK_NOT_FOUND: { status: 404, message: 'ご意見が見つかりません' },
  BACKUP_FILE_NOT_FOUND: { status: 404, message: 'バックアップファイルが見つかりません' },

  // ========== バックアップ ==========
  INVALID_BACKUP_FILE: { status: 400, message: 'バックアップファイルの形式が不正です' },
  TSUMESHOGI_IMPORT_CONFLICT: {
    status: 409,
    message:
      'ファイルどおりに取り込むと、同じ手数・問題番号（または同じ局面）の詰将棋が2つになります',
  },
  IMPORT_KEY_CONFLICT: {
    status: 409,
    message: '取り込むファイルの目印（key）が、ほかのコースのものとぶつかっています',
  },

  // ========== 今日の1問 ==========
  DAILY_PROBLEM_EXPIRED: { status: 400, message: 'この問題の受付は終わりました' },

  // ========== ご意見 ==========
  FEEDBACK_RATE_LIMITED: {
    status: 429,
    message: 'ご意見の送信が続いています。しばらくしてからもう一度送ってください',
  },
  FEEDBACK_EDIT_EXPIRED: { status: 400, message: 'このご意見はもう書き直せません' },

  // ========== 飛び級テスト ==========
  SKIP_TEST_NOT_AVAILABLE: { status: 404, message: 'この章の飛び級テストはありません' },
  SKIP_TEST_ALREADY_TAKEN: {
    status: 409,
    message: '今日はもうこの章の飛び級テストを受けました。また明日ためしてください',
  },
  SKIP_TEST_ALREADY_UNLOCKED: { status: 409, message: 'この章のレッスンはもう開いています' },
  SKIP_TEST_ATTEMPT_NOT_FOUND: { status: 404, message: '飛び級テストが見つかりません' },
  SKIP_TEST_ATTEMPT_FINISHED: { status: 409, message: 'この飛び級テストはもう終わっています' },
  SKIP_TEST_ATTEMPT_EXPIRED: {
    status: 409,
    message: '時間が過ぎたので、この飛び級テストは終わりました',
  },
  SKIP_TEST_ANSWER_OUT_OF_ORDER: { status: 409, message: '答える問題の順番がちがいます' },

  // ========== 詰将棋（管理） ==========
  TSUMESHOGI_DUPLICATE_SFEN: { status: 409, message: '同じ局面の詰将棋がもうあります' },
  TSUMESHOGI_IN_USE: {
    status: 409,
    message:
      'この問題は遊んだ記録があるので削除できません。かわりに非公開（アーカイブ）にしてください',
  },

  // ========== 参考棋譜（管理・手元だけ） ==========
  KIFU_NOT_FOUND: { status: 404, message: '棋譜が見つかりません' },
  KIFU_PARSE_ERROR: { status: 400, message: '棋譜が読めません' },
  KIFU_DUPLICATE: { status: 409, message: '同じ棋譜がもうあります' },

  // ========== サーバーの CPU（やねうら王） ==========
  CPU_ILLEGAL_POSITION: { status: 400, message: '局面か指し手が正しくありません' },
  CPU_GAME_OVER: { status: 400, message: 'この局面ではもう指せる手がありません' },
  CPU_BUSY: {
    status: 503,
    message: 'いまサーバーの駒猫が混みあっています。少し待ってからもう一度お試しください',
  },
  CPU_ENGINE_UNAVAILABLE: { status: 503, message: 'サーバーの駒猫がいまお休み中です' },

  // ========== ゲーミフィケーション ==========
  NO_HEARTS_LEFT: { status: 400, message: 'ハートがありません' },

  // ========== サーバー ==========
  INTERNAL_ERROR: { status: 500, message: 'サーバーエラーが発生しました' },
  DATABASE_ERROR: { status: 500, message: 'データベースエラーが発生しました' },
} as const

export type ErrorCode = keyof typeof ErrorCodes
