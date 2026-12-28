/**
 * 説明・クイズの「盤の図」の設定パネル（右パネル）
 *
 * - 盤の図を出すか
 * - 表示する範囲（筋・段）
 * - 盤のクリックで何をするか（駒を置く / 強調（濃い・淡い）/ 矢印）
 * - 強調・矢印の一覧と消去
 */

import type { DiagramRange } from '@komaneko/shared'

import type { LectureDraft } from '../../lib/lesson/lectureStep'

/** 盤のクリックで何をするか */
export type DiagramTool = 'pieces' | 'strong' | 'soft' | 'arrow'

const TOOLS: { value: DiagramTool; label: string; hint: string }[] = [
  { value: 'pieces', label: '駒を置く', hint: '左の駒パレットで駒を置く・動かす' },
  { value: 'strong', label: '強調（濃い）', hint: 'マスをクリックで濃いオレンジ。もう一度で消す' },
  { value: 'soft', label: '強調（淡い）', hint: 'マスをクリックで淡いオレンジ。もう一度で消す' },
  {
    value: 'arrow',
    label: '矢印',
    hint: '始まりのマス → 終わりのマスの順にクリック。同じ矢印で消す',
  },
]

const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const RANK_KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

interface LectureDiagramPanelProps {
  draft: LectureDraft
  onChange: (draft: LectureDraft) => void
  tool: DiagramTool
  onToolChange: (tool: DiagramTool) => void
}

export function LectureDiagramPanel({
  draft,
  onChange,
  tool,
  onToolChange,
}: LectureDiagramPanelProps) {
  const setRange = (patch: Partial<DiagramRange>) => {
    const next = { ...draft.range, ...patch }
    // 小さいほうが大きいほうを超えないようにそろえる
    if (next.fileMin > next.fileMax) {
      if ('fileMin' in patch) next.fileMax = next.fileMin
      else next.fileMin = next.fileMax
    }
    if (next.rankMin > next.rankMax) {
      if ('rankMin' in patch) next.rankMax = next.rankMin
      else next.rankMin = next.rankMax
    }
    onChange({ ...draft, range: next })
  }

  const select = (value: number, onSelect: (v: number) => void, label: (n: number) => string) => (
    <select
      value={value}
      onChange={(e) => onSelect(Number(e.target.value))}
      disabled={!draft.hasDiagram}
      className="px-2 py-1 border border-slate-200 rounded text-sm disabled:opacity-50"
    >
      {NUMBERS.map((n) => (
        <option key={n} value={n}>
          {label(n)}
        </option>
      ))}
    </select>
  )

  return (
    <div className="h-full flex flex-col">
      <div className="px-3 py-2 border-b border-slate-100">
        <h2 className="text-sm font-medium text-slate-700">盤の図</h2>
      </div>
      <div className="flex-1 overflow-auto p-3 space-y-4 text-sm">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.hasDiagram}
            onChange={(e) => onChange({ ...draft, hasDiagram: e.target.checked })}
          />
          <span className="text-slate-700">盤の図を出す</span>
        </label>

        <fieldset className="space-y-2" disabled={!draft.hasDiagram}>
          <legend className="text-xs font-medium text-slate-500 mb-1">表示する範囲</legend>
          <div className="flex items-center gap-1.5">
            <span className="w-6 text-slate-500">筋</span>
            {select(draft.range.fileMax, (v) => setRange({ fileMax: v }), String)}
            <span className="text-slate-400">〜</span>
            {select(draft.range.fileMin, (v) => setRange({ fileMin: v }), String)}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-6 text-slate-500">段</span>
            {select(
              draft.range.rankMin,
              (v) => setRange({ rankMin: v }),
              (n) => RANK_KANJI[n - 1] ?? '',
            )}
            <span className="text-slate-400">〜</span>
            {select(
              draft.range.rankMax,
              (v) => setRange({ rankMax: v }),
              (n) => RANK_KANJI[n - 1] ?? '',
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({ ...draft, range: { fileMin: 1, fileMax: 9, rankMin: 1, rankMax: 9 } })
            }
            className="text-xs text-primary hover:text-primary-dark disabled:opacity-50"
          >
            盤全体にする
          </button>
        </fieldset>

        <fieldset className="space-y-1.5" disabled={!draft.hasDiagram}>
          <legend className="text-xs font-medium text-slate-500 mb-1">盤をクリックしたとき</legend>
          {TOOLS.map((t) => (
            <label key={t.value} className="flex items-start gap-2 cursor-pointer">
              <input
                type="radio"
                name="diagram-tool"
                className="mt-1"
                checked={tool === t.value}
                onChange={() => onToolChange(t.value)}
              />
              <span>
                <span className="text-slate-700">{t.label}</span>
                <span className="block text-xs text-slate-400">{t.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="space-y-1 text-xs text-slate-500" aria-live="polite">
          <div className="flex items-center justify-between">
            <span>強調 {draft.highlights.length} マス</span>
            <button
              type="button"
              onClick={() => onChange({ ...draft, highlights: [] })}
              disabled={draft.highlights.length === 0}
              className="text-slate-500 hover:text-red-600 disabled:opacity-30"
            >
              すべて消す
            </button>
          </div>
          <div className="flex items-center justify-between">
            <span>矢印 {draft.arrows.length} 本</span>
            <button
              type="button"
              onClick={() => onChange({ ...draft, arrows: [] })}
              disabled={draft.arrows.length === 0}
              className="text-slate-500 hover:text-red-600 disabled:opacity-30"
            >
              すべて消す
            </button>
          </div>
          {draft.arrows.length > 0 && (
            <ul className="pl-2 text-slate-400">
              {draft.arrows.map((a) => (
                <li key={`${a.from}-${a.to}`}>
                  {a.from} → {a.to}
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          範囲の外（暗いマス）の強調・矢印は保存しません。持ち駒は図に出ません。
        </p>
      </div>
    </div>
  )
}
