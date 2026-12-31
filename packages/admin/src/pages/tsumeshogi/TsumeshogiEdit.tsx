/**
 * 詰将棋の追加・編集ページ
 *
 * - 盤面: 駒を置く・動かす・消す、持ち駒（駒台をクリックで足す、持ち駒をクリックで減らす）、SFEN の貼り付け
 * - 正解手順: 盤で手を指して入れる（攻め方・玉方の手を交互に）。将棋エンジンの手順をそのまま入れることもできる
 * - 解説文、公開・下書き・アーカイブ、手数
 * - 変えるたびにアプリの将棋エンジン（mateSolver）で確かめる（詰むか・正解手順が正しいか・余詰）。保存の前にもう一度確かめ、
 *   だめなら理由を見せる（エラーがあると公開できない。下書きなら理由を見たうえで保存できる）
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { applyMove as appApplyMove } from '../../../../app/lib/shogi/moveGenerator'
import type { BoardState as AppBoardState } from '../../../../app/lib/shogi/types'
import { ApiClientError } from '../../api/client'
import {
  type ApiTsumeshogi,
  type TsumeshogiStatus,
  createTsumeshogi,
  deleteTsumeshogi,
  getTsumeshogi,
  updateTsumeshogi,
} from '../../api/tsumeshogi'
import { EditorPanel, PromotionDialog } from '../../components/lesson'
import { ShogiBoardWithStands } from '../../components/shogi/ShogiBoardWithStands'
import { dropToSfenMove, positionToSfenMove } from '../../lib/lesson/moveTreeUtils'
import type { EditorMode } from '../../lib/lesson/types'
import { confirmDanger } from '../../lib/safety/confirmDanger'
import {
  canPromote,
  getDropPositions,
  getPossibleMoves,
  mustPromote,
} from '../../lib/shogi/moveGenerator'
import { EMPTY_BOARD_SFEN, INITIAL_SFEN } from '../../lib/shogi/sfen'
import type { BoardState, PieceType, Player, Position } from '../../lib/shogi/types'
import {
  NEW_PROBLEM_SFEN,
  changeHand,
  fillDefenderHand,
  normalizeSfenText,
  setAttacker,
  toStoredSfen,
  tryParseSfen,
} from '../../lib/tsumeshogi/editor'
import {
  type VerifyIssue,
  type VerifyResult,
  parseUsi,
  toKifLine,
  verifyTsumeshogi,
} from '../../lib/tsumeshogi/verify'

const MOVE_COUNTS = [1, 3, 5, 7, 9, 11, 13]

const STATUS_OPTIONS: { value: TsumeshogiStatus; label: string }[] = [
  { value: 'draft', label: '下書き' },
  { value: 'published', label: '公開' },
  { value: 'archived', label: 'アーカイブ（非公開）' },
]

const ISSUE_STYLES: Record<VerifyIssue['level'], { box: string; mark: string }> = {
  error: { box: 'bg-red-50 border-red-200 text-red-800', mark: '✕' },
  warning: { box: 'bg-amber-50 border-amber-200 text-amber-800', mark: '!' },
  info: { box: 'bg-slate-50 border-slate-200 text-slate-600', mark: 'i' },
}

interface Draft {
  sfen: string
  moveCount: number
  status: TsumeshogiStatus
  solution: string[]
  explanation: string
}

/** 保存の前に見せる確認 */
interface SaveCheck {
  result: VerifyResult
  /** エラーがあるので公開はできない */
  blocked: boolean
}

function errorMessage(e: unknown): string {
  if (e instanceof ApiClientError) return e.message
  return e instanceof Error ? e.message : '不明なエラー'
}

function opponent(p: Player): Player {
  return p === 'sente' ? 'gote' : 'sente'
}

/** 正解手順を指した局面（読めない手があればそこまで） */
function replay(start: BoardState, solution: string[]): BoardState {
  let state = start as AppBoardState
  for (const usi of solution) {
    const move = parseUsi(usi, state)
    if (!move) break
    state = appApplyMove(state, move)
  }
  return state as BoardState
}

function IssueList({ issues }: { issues: VerifyIssue[] }) {
  return (
    <ul className="space-y-1.5">
      {issues.map((issue, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: 表示だけの並び
          key={i}
          className={`flex gap-2 rounded-lg border px-2.5 py-1.5 text-xs leading-relaxed ${ISSUE_STYLES[issue.level].box}`}
        >
          <span className="font-bold">{ISSUE_STYLES[issue.level].mark}</span>
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  )
}

export function TsumeshogiEdit() {
  const { id } = useParams<{ id: string }>()
  const isNew = !id
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [original, setOriginal] = useState<ApiTsumeshogi | null>(null)
  const [draft, setDraft] = useState<Draft | null>(
    isNew
      ? {
          sfen: NEW_PROBLEM_SFEN,
          moveCount: Number(searchParams.get('moveCount') ?? 3),
          status: 'draft',
          solution: [],
          explanation: '',
        }
      : null,
  )
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sfenText, setSfenText] = useState(isNew ? NEW_PROBLEM_SFEN : '')
  const [sfenError, setSfenError] = useState<string | null>(null)
  const [mode, setMode] = useState<EditorMode>('setup')
  const [palettePiece, setPalettePiece] = useState<PieceType | null>(null)
  const [paletteOwner, setPaletteOwner] = useState<Player>('sente')
  const [setupSelected, setSetupSelected] = useState<Position | null>(null)
  const [moveSelected, setMoveSelected] = useState<Position | null>(null)
  const [handSelected, setHandSelected] = useState<PieceType | null>(null)
  const [possibleMoves, setPossibleMoves] = useState<Position[]>([])
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Position
    to: Position
    pieceType: PieceType
  } | null>(null)
  const [result, setResult] = useState<VerifyResult | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveCheck, setSaveCheck] = useState<SaveCheck | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  // 読み込み
  useEffect(() => {
    if (isNew || !id) return
    getTsumeshogi(id)
      .then((p) => {
        setOriginal(p)
        setDraft({
          sfen: p.sfen,
          moveCount: p.moveCount,
          status: p.status,
          solution: p.solution,
          explanation: p.explanation,
        })
        setSfenText(p.sfen)
      })
      .catch((e) => setLoadError(errorMessage(e)))
  }, [id, isNew])

  const startState = useMemo(() => (draft ? tryParseSfen(draft.sfen) : null), [draft])
  const attacker: Player = startState?.turn ?? 'sente'
  const boardState = useMemo(() => {
    if (!startState || !draft) return null
    return mode === 'moves' ? replay(startState, draft.solution) : startState
  }, [startState, draft, mode])
  /** 正解手順の入力で、次に指す側 */
  const mover: Player = draft && draft.solution.length % 2 === 1 ? opponent(attacker) : attacker
  const solutionFull = !!draft && draft.solution.length >= draft.moveCount

  // 変えるたびに確かめる（少し待ってから）
  useEffect(() => {
    if (!draft) return
    setVerifying(true)
    const timer = setTimeout(() => {
      setResult(verifyTsumeshogi(draft.sfen, draft.moveCount, draft.solution))
      setVerifying(false)
    }, 300)
    return () => clearTimeout(timer)
  }, [draft])

  const update = useCallback((patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d))
    setSavedMessage(null)
  }, [])

  const setStart = useCallback(
    (state: BoardState) => {
      const sfen = toStoredSfen(state)
      update({ sfen })
      setSfenText(sfen)
      setSfenError(null)
    },
    [update],
  )

  const clearMoveSelection = () => {
    setMoveSelected(null)
    setHandSelected(null)
    setPossibleMoves([])
  }

  // ---------------------------------------------------------------------------
  // 盤面の編集
  // ---------------------------------------------------------------------------

  const handleSetupCellClick = (row: number, col: number) => {
    if (!startState) return
    const board = startState.board.map((r) => [...r])
    const cell = board[row]![col]
    if (palettePiece) {
      if (cell) {
        setPalettePiece(null)
        setSetupSelected({ row, col })
      } else {
        board[row]![col] = { type: palettePiece, owner: paletteOwner }
        setStart({ ...startState, board })
      }
      return
    }
    if (setupSelected) {
      if (setupSelected.row === row && setupSelected.col === col) {
        board[row]![col] = null
      } else {
        const piece = board[setupSelected.row]![setupSelected.col]
        board[setupSelected.row]![setupSelected.col] = null
        board[row]![col] = piece ?? null
      }
      setSetupSelected(null)
      setStart({ ...startState, board })
      return
    }
    if (cell) setSetupSelected({ row, col })
  }

  const handleStandClick = (owner: Player) => {
    if (!startState || !palettePiece) return
    if (!['hi', 'kaku', 'kin', 'gin', 'kei', 'kyo', 'fu'].includes(palettePiece)) return
    setStart(changeHand(startState, owner, palettePiece, 1))
  }

  const handleSetupHandClick = (owner: Player, type: PieceType) => {
    if (!startState) return
    setStart(changeHand(startState, owner, type, -1))
  }

  const handleSfenApply = () => {
    const text = normalizeSfenText(sfenText)
    const state = tryParseSfen(text)
    if (!state || !/^\S+ [bw] \S+$/.test(text)) {
      setSfenError('SFEN を読めません（例: 4k4/9/4P4/9/9/9/9/9/9 b G2r2b3g4s4n4l17p）')
      return
    }
    setStart(state)
  }

  // ---------------------------------------------------------------------------
  // 正解手順の入力
  // ---------------------------------------------------------------------------

  const pushMove = (usi: string) => {
    if (!draft) return
    update({ solution: [...draft.solution, usi] })
    clearMoveSelection()
  }

  const handleMovesCellClick = (row: number, col: number) => {
    if (!boardState || solutionFull) return
    const pos = { row, col }
    const isTarget = possibleMoves.some((m) => m.row === row && m.col === col)
    if (handSelected && isTarget) {
      pushMove(dropToSfenMove(handSelected, pos))
      return
    }
    if (moveSelected && isTarget) {
      const piece = boardState.board[moveSelected.row]![moveSelected.col]
      if (!piece) return
      if (canPromote(piece.type, moveSelected, pos, mover)) {
        if (mustPromote(piece.type, pos, mover)) {
          pushMove(positionToSfenMove(moveSelected, pos, true))
        } else {
          setPendingPromotion({ from: moveSelected, to: pos, pieceType: piece.type })
        }
      } else {
        pushMove(positionToSfenMove(moveSelected, pos, false))
      }
      return
    }
    const piece = boardState.board[row]![col]
    if (piece && piece.owner === mover) {
      setMoveSelected(pos)
      setHandSelected(null)
      setPossibleMoves(getPossibleMoves(boardState.board, pos, piece))
      return
    }
    clearMoveSelection()
  }

  const handleMovesHandClick = (owner: Player, type: PieceType) => {
    if (!boardState || owner !== mover || solutionFull) return
    if (handSelected === type) {
      clearMoveSelection()
      return
    }
    setMoveSelected(null)
    setHandSelected(type)
    setPossibleMoves(getDropPositions(boardState.board, type, owner))
  }

  // ---------------------------------------------------------------------------
  // 保存・削除
  // ---------------------------------------------------------------------------

  const doSave = async (status: TsumeshogiStatus) => {
    if (!draft) return
    setSaving(true)
    setSaveCheck(null)
    try {
      const input = { ...draft, status }
      if (isNew) {
        const created = await createTsumeshogi(input)
        navigate(`/tsumeshogi/${created.id}`, { replace: true })
        return
      }
      const saved = await updateTsumeshogi(id!, input)
      setOriginal((o) => (o ? { ...o, ...saved } : o))
      setDraft((d) => (d ? { ...d, status: saved.status } : d))
      setSavedMessage(`保存しました（${saved.moveCount}手詰 第${saved.problemNumber}問）`)
    } catch (e) {
      alert(`保存できませんでした: ${errorMessage(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const handleSave = () => {
    if (!draft) return
    const fresh = verifyTsumeshogi(draft.sfen, draft.moveCount, draft.solution)
    setResult(fresh)
    const hasError = fresh.issues.some((i) => i.level === 'error')
    const hasWarning = fresh.issues.some((i) => i.level === 'warning')
    if (hasError || hasWarning) {
      setSaveCheck({ result: fresh, blocked: hasError && draft.status === 'published' })
      return
    }
    doSave(draft.status)
  }

  const handleDelete = async () => {
    if (!original) return
    const label = `${original.moveCount}手詰 第${original.problemNumber}問`
    if (!confirmDanger(`${label}を削除しますか？（もとに戻せません）`, `${label}を削除`)) return
    try {
      await deleteTsumeshogi(original.id)
      navigate(`/tsumeshogi?moveCount=${original.moveCount}`)
    } catch (e) {
      alert(errorMessage(e))
    }
  }

  // ---------------------------------------------------------------------------

  if (loadError) return <div className="p-8 text-red-600">{loadError}</div>
  if (!draft) return <div className="p-8 text-slate-500">読み込み中...</div>

  const solutionKifs = toKifLine(draft.sfen, draft.solution)
  const bookLine = result?.bookLine ?? []
  const backTo = `/tsumeshogi?moveCount=${original?.moveCount ?? draft.moveCount}`

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* ヘッダー */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <Link to={backTo} className="text-sm text-slate-500 hover:text-slate-700">
            ← 一覧
          </Link>
          <h1 className="text-xl font-bold text-slate-800">
            {isNew ? '詰将棋を追加' : `${original?.moveCount}手詰 第${original?.problemNumber}問`}
          </h1>
          {original && (
            <span className="text-xs text-slate-500">
              解いた人 {original.solvedUsers} / 遊んだ人 {original.playedUsers}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {savedMessage && <span className="text-sm text-emerald-700">{savedMessage}</span>}
          {!isNew && (
            <button
              type="button"
              onClick={handleDelete}
              className="px-3 py-2 text-sm text-red-600 bg-white border border-slate-200 rounded-lg hover:bg-red-50"
            >
              削除
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[auto_1fr]">
        {/* 盤 */}
        <div className="space-y-3">
          <EditorPanel
            mode={mode}
            onModeChange={(m) => {
              setMode(m)
              clearMoveSelection()
              setSetupSelected(null)
            }}
            selectedPiece={palettePiece}
            selectedOwner={paletteOwner}
            onPieceSelect={(piece, owner) => {
              setPalettePiece(piece)
              setPaletteOwner(owner)
              setSetupSelected(null)
            }}
            onReset={() => setStart({ ...tryParseSfen(EMPTY_BOARD_SFEN)!, turn: attacker })}
            onSetInitialPosition={() => setStart(tryParseSfen(INITIAL_SFEN)!)}
          />
          <div className="bg-white rounded-lg border border-slate-200 p-4 flex justify-center">
            {boardState ? (
              <ShogiBoardWithStands
                boardState={boardState}
                perspective={attacker}
                cellSize={44}
                onCellClick={mode === 'setup' ? handleSetupCellClick : handleMovesCellClick}
                onSenteStandClick={mode === 'setup' ? () => handleStandClick('sente') : undefined}
                onGoteStandClick={mode === 'setup' ? () => handleStandClick('gote') : undefined}
                onSenteHandPieceClick={(t) =>
                  mode === 'setup'
                    ? handleSetupHandClick('sente', t)
                    : handleMovesHandClick('sente', t)
                }
                onGoteHandPieceClick={(t) =>
                  mode === 'setup'
                    ? handleSetupHandClick('gote', t)
                    : handleMovesHandClick('gote', t)
                }
                selectedPosition={mode === 'setup' ? setupSelected : moveSelected}
                selectedHandPiece={mode === 'moves' && mover === 'sente' ? handSelected : null}
                selectedGoteHandPiece={mode === 'moves' && mover === 'gote' ? handSelected : null}
                possibleMoves={mode === 'moves' ? possibleMoves : []}
              />
            ) : (
              <p className="text-sm text-red-600">盤面を読めません。SFEN を直してください</p>
            )}
          </div>
          <p className="text-xs text-slate-400 max-w-[460px]">
            {mode === 'setup'
              ? '駒を選んでマスをクリックで置く。盤の駒をクリック → 別のマスで移動、同じマスで消す。駒を選んで駒台をクリックで持ち駒を足す、持ち駒をクリックで減らす'
              : solutionFull
                ? '手数ぶん入れました。直すときは「1手戻す」'
                : `${draft.solution.length + 1}手目（${mover === attacker ? '攻め方' : '玉方'}）を盤で指してください`}
          </p>
        </div>

        {/* 設定・手順・結果 */}
        <div className="space-y-4 min-w-0">
          <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-600">
                手数
                <select
                  value={draft.moveCount}
                  onChange={(e) => update({ moveCount: Number(e.target.value) })}
                  className="border border-slate-200 rounded-md px-2 py-1 text-sm"
                >
                  {MOVE_COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n}手詰
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                攻め方
                <select
                  value={attacker}
                  onChange={(e) =>
                    startState && setStart(setAttacker(startState, e.target.value as Player))
                  }
                  className="border border-slate-200 rounded-md px-2 py-1 text-sm"
                >
                  <option value="sente">先手（▲）</option>
                  <option value="gote">後手（△）</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                状態
                <select
                  value={draft.status}
                  onChange={(e) => update({ status: e.target.value as TsumeshogiStatus })}
                  className="border border-slate-200 rounded-md px-2 py-1 text-sm"
                >
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => startState && setStart(fillDefenderHand(startState))}
                className="text-xs text-primary hover:text-primary-dark font-medium"
                title="盤と駒台にない駒をすべて玉方の持ち駒にする（詰将棋のふつうの決まり）"
              >
                残りの駒を玉方の持ち駒にする
              </button>
            </div>
            <div>
              <div className="flex gap-2">
                <input
                  value={sfenText}
                  onChange={(e) => setSfenText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSfenApply()}
                  spellCheck={false}
                  className="flex-1 font-mono text-xs border border-slate-200 rounded-md px-2 py-1.5"
                  aria-label="SFEN"
                />
                <button
                  type="button"
                  onClick={handleSfenApply}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  SFEN を読み込む
                </button>
              </div>
              {sfenError && <p className="mt-1 text-xs text-red-600">{sfenError}</p>}
            </div>
          </section>

          <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-700">
                正解手順
                <span className="ml-2 font-normal text-xs text-slate-400">
                  {draft.solution.length}/{draft.moveCount}手
                </span>
              </h2>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('moves')}
                  className="text-primary font-medium"
                >
                  盤で入れる
                </button>
                <button
                  type="button"
                  disabled={bookLine.length !== draft.moveCount}
                  onClick={() => update({ solution: bookLine.map((m) => m.usi) })}
                  className="text-primary font-medium disabled:opacity-30"
                >
                  将棋エンジンの手順を入れる
                </button>
                <button
                  type="button"
                  disabled={draft.solution.length === 0}
                  onClick={() => {
                    update({ solution: draft.solution.slice(0, -1) })
                    clearMoveSelection()
                  }}
                  className="text-slate-500 disabled:opacity-30"
                >
                  1手戻す
                </button>
                <button
                  type="button"
                  disabled={draft.solution.length === 0}
                  onClick={() => {
                    update({ solution: [] })
                    clearMoveSelection()
                  }}
                  className="text-slate-500 hover:text-red-600 disabled:opacity-30"
                >
                  クリア
                </button>
              </div>
            </div>
            {draft.solution.length === 0 ? (
              <p className="text-xs text-slate-400">
                未入力（入れなくても保存できます。いまのアプリは、入れた手順ではなく将棋エンジンで読んだ手順を解答に見せます）
              </p>
            ) : (
              <ol className="flex flex-wrap gap-1.5" data-testid="solution-moves">
                {solutionKifs.map((kif, i) => (
                  <li
                    // biome-ignore lint/suspicious/noArrayIndexKey: 手順は順番そのもの
                    key={i}
                    className="px-2 py-0.5 rounded-md bg-slate-100 text-sm text-slate-700"
                  >
                    <span className="mr-1 text-[10px] text-slate-400">{i + 1}</span>
                    {kif}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-700">将棋エンジンで確かめた結果</h2>
              <span className="text-xs text-slate-400">
                {verifying
                  ? '確かめています…'
                  : result?.mateLength
                    ? `最短 ${result.mateLength}手で詰み`
                    : ''}
              </span>
            </div>
            {result && (
              <>
                {result.ok && !result.issues.some((i) => i.level === 'warning') && (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800">
                    ✓ {draft.moveCount}手で詰みます。余詰はありません
                  </p>
                )}
                <IssueList issues={result.issues} />
                {bookLine.length > 0 && (
                  <p className="text-xs text-slate-500">
                    将棋エンジンの手順: {bookLine.map((m) => m.kif).join(' ')}
                  </p>
                )}
              </>
            )}
          </section>

          <section className="bg-white rounded-lg border border-slate-200 p-4 space-y-2">
            <h2 className="text-sm font-bold text-slate-700">解説</h2>
            <textarea
              value={draft.explanation}
              onChange={(e) => update({ explanation: e.target.value })}
              rows={4}
              maxLength={2000}
              placeholder="例: 初手の金打ちで玉の逃げ道をふさぎ…"
              className="w-full border border-slate-200 rounded-md px-3 py-2 text-sm"
            />
          </section>
        </div>
      </div>

      {pendingPromotion && (
        <PromotionDialog
          pieceType={pendingPromotion.pieceType}
          onChoice={(promote) => {
            pushMove(positionToSfenMove(pendingPromotion.from, pendingPromotion.to, promote))
            setPendingPromotion(null)
          }}
        />
      )}

      {saveCheck && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div
            data-testid="save-check"
            className="bg-white rounded-xl shadow-xl p-6 w-full max-w-lg mx-4 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-800">
              {saveCheck.blocked
                ? 'このままでは公開できません'
                : saveCheck.result.issues.some((i) => i.level === 'error')
                  ? '問題にエラーがあります'
                  : '余詰などの注意があります'}
            </h3>
            <IssueList issues={saveCheck.result.issues.filter((i) => i.level !== 'info')} />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveCheck(null)}
                className="px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                もどって直す
              </button>
              {saveCheck.blocked ? (
                <button
                  type="button"
                  onClick={() => doSave('draft')}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-700 rounded-lg"
                >
                  下書きとして保存
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => doSave(draft.status)}
                  className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg"
                >
                  このまま保存
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
