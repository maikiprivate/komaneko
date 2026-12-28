/**
 * 説明・クイズの文の編集（盤の下）
 *
 * - 説明: タイトル、本文（駒猫のせりふ）。盤の図がないときは見せ方
 *   （駒猫が主役・ポイントカード・図解つき）を選び、要点や棒を入れる
 * - クイズ: 問い、選択肢 2〜4（正解を1つ選ぶ）、解説
 */

import {
  LESSON_STEP_LIMITS,
  SLIDE_LAYOUTS,
  SLIDE_POINT_ICONS,
  type SlideLayout,
  type SlidePointIcon,
} from '@komaneko/shared'

import {
  type LectureDraft,
  type LectureStepType,
  addChartBar,
  addChoice,
  addPointItem,
  removeChartBar,
  removeChoice,
  removePointItem,
} from '../../lib/lesson/lectureStep'

const INPUT_CLASS =
  'w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors'
const CARD_CLASS = 'bg-white rounded-xl p-4 shadow-sm border border-slate-200'
const LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-2'
const SMALL_BUTTON_CLASS = 'text-xs text-primary hover:text-primary-dark disabled:opacity-30'
const REMOVE_BUTTON_CLASS = 'p-1 text-slate-400 hover:text-red-500 disabled:opacity-30'

const LAYOUT_OPTIONS: Record<SlideLayout, { name: string; hint: string }> = {
  character: { name: '駒猫が主役', hint: '大きな駒猫と吹き出し。導入・気持ち・まとめに' },
  points: { name: 'ポイントカード', hint: '大事な一文と要点 2〜3。本文はカードの下の一言' },
  chart: { name: '図解つき', hint: '横棒のくらべ図。本文はカードの下の説明' },
}

const ICON_NAMES: Record<SlidePointIcon, string> = {
  bolt: '稲妻',
  shield: '盾',
  check: 'チェック',
  clock: '時計',
  star: '星',
}

interface LectureFieldsPanelProps {
  type: LectureStepType
  draft: LectureDraft
  onChange: (draft: LectureDraft) => void
}

export function LectureFieldsPanel({ type, draft, onChange }: LectureFieldsPanelProps) {
  const L = LESSON_STEP_LIMITS

  if (type === 'slide') {
    return (
      <>
        <div className={CARD_CLASS}>
          <label className={LABEL_CLASS} htmlFor="slide-title">
            タイトル
          </label>
          <input
            id="slide-title"
            type="text"
            value={draft.title}
            maxLength={L.slideTitle}
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
            className={INPUT_CLASS}
            placeholder="美濃囲いは、この形"
          />
        </div>
        <div className={CARD_CLASS}>
          <label className={LABEL_CLASS} htmlFor="slide-body">
            本文（駒猫のせりふ）
          </label>
          <textarea
            id="slide-body"
            value={draft.body}
            maxLength={L.slideBody}
            rows={4}
            onChange={(e) => onChange({ ...draft, body: e.target.value })}
            className={`${INPUT_CLASS} resize-y`}
            placeholder="玉を右の端に寄せて、金2枚と銀1枚でくっつけて守るにゃ。"
          />
          <p className="mt-1 text-right text-xs text-slate-400">
            {draft.body.length} / {L.slideBody}
          </p>
        </div>
        {draft.hasDiagram ? null : <SlideLayoutFields draft={draft} onChange={onChange} />}
      </>
    )
  }

  return (
    <>
      <div className={CARD_CLASS}>
        <label className={LABEL_CLASS} htmlFor="quiz-question">
          問い
        </label>
        <input
          id="quiz-question"
          type="text"
          value={draft.question}
          maxLength={L.quizQuestion}
          onChange={(e) => onChange({ ...draft, question: e.target.value })}
          className={INPUT_CLASS}
          placeholder="この囲いの名前は？"
        />
      </div>

      <fieldset className={CARD_CLASS}>
        <legend className="sr-only">選択肢</legend>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-slate-700">
            選択肢（{L.minChoices}〜{L.maxChoices}。正解に印）
          </span>
          <button
            type="button"
            onClick={() => onChange(addChoice(draft))}
            disabled={draft.choices.length >= L.maxChoices}
            className="text-xs text-primary hover:text-primary-dark disabled:opacity-30"
          >
            ＋ 選択肢を足す
          </button>
        </div>
        <div className="space-y-2">
          {draft.choices.map((choice, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 選択肢の番号そのものがキー
            <div key={index} className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap cursor-pointer">
                <input
                  type="radio"
                  name="quiz-answer"
                  checked={draft.answerIndex === index}
                  onChange={() => onChange({ ...draft, answerIndex: index })}
                  aria-label={`選択肢${index + 1}を正解にする`}
                />
                正解
              </label>
              <input
                type="text"
                value={choice}
                maxLength={L.quizChoice}
                onChange={(e) => {
                  const choices = [...draft.choices]
                  choices[index] = e.target.value
                  onChange({ ...draft, choices })
                }}
                className={INPUT_CLASS}
                placeholder={`選択肢${index + 1}`}
                aria-label={`選択肢${index + 1}`}
              />
              <button
                type="button"
                onClick={() => onChange(removeChoice(draft, index))}
                disabled={draft.choices.length <= L.minChoices}
                className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-30"
                aria-label={`選択肢${index + 1}をはずす`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </fieldset>

      <div className={CARD_CLASS}>
        <label className={LABEL_CLASS} htmlFor="quiz-explanation">
          解説（答えたあとに表示）
        </label>
        <textarea
          id="quiz-explanation"
          value={draft.explanation}
          maxLength={L.quizExplanation}
          rows={3}
          onChange={(e) => onChange({ ...draft, explanation: e.target.value })}
          className={`${INPUT_CLASS} resize-y`}
          placeholder="玉が２八にいて、金2枚と銀1枚がくっつくのが美濃囲いにゃ。"
        />
      </div>
    </>
  )
}

/** 図のない説明の見せ方と、ポイントカード・図解の中身 */
function SlideLayoutFields({
  draft,
  onChange,
}: {
  draft: LectureDraft
  onChange: (draft: LectureDraft) => void
}) {
  const L = LESSON_STEP_LIMITS
  const { points, chart } = draft
  const setPoints = (next: Partial<typeof points>) =>
    onChange({ ...draft, points: { ...points, ...next } })
  const setChart = (next: Partial<typeof chart>) =>
    onChange({ ...draft, chart: { ...chart, ...next } })

  return (
    <>
      <fieldset className={CARD_CLASS}>
        <legend className="sr-only">見せ方</legend>
        <span className={LABEL_CLASS}>見せ方（盤の図がないとき）</span>
        <div className="grid grid-cols-3 gap-2">
          {SLIDE_LAYOUTS.map((layout) => (
            <label
              key={layout}
              className={`cursor-pointer rounded-lg border p-2 text-xs ${
                draft.layout === layout
                  ? 'border-primary bg-primary/5 text-slate-800'
                  : 'border-slate-200 text-slate-500'
              }`}
            >
              <input
                type="radio"
                name="slide-layout"
                className="sr-only"
                checked={draft.layout === layout}
                onChange={() => onChange({ ...draft, layout })}
              />
              <span className="block font-medium">{LAYOUT_OPTIONS[layout].name}</span>
              <span className="mt-0.5 block text-[11px] leading-snug">
                {LAYOUT_OPTIONS[layout].hint}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {draft.layout === 'points' && (
        <fieldset className={CARD_CLASS}>
          <legend className="sr-only">ポイントカード</legend>
          <label className={LABEL_CLASS} htmlFor="points-headline">
            大事な一文（2行まで）
          </label>
          <input
            id="points-headline"
            type="text"
            value={points.headline}
            maxLength={L.pointHeadline}
            onChange={(e) => setPoints({ headline: e.target.value })}
            className={INPUT_CLASS}
            placeholder="囲いごとに、強い向きがある"
          />
          <div className="mt-3 mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">
              要点（{L.minPoints}〜{L.maxPoints}）
            </span>
            <button
              type="button"
              onClick={() => onChange(addPointItem(draft))}
              disabled={points.items.length >= L.maxPoints}
              className={SMALL_BUTTON_CLASS}
            >
              ＋ 要点を足す
            </button>
          </div>
          <div className="space-y-2">
            {points.items.map((item, index) => {
              const setItem = (next: Partial<typeof item>) =>
                setPoints({
                  items: points.items.map((it, i) => (i === index ? { ...it, ...next } : it)),
                })
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: 要点の番号そのものがキー
                <div key={index} className="flex items-start gap-2">
                  <select
                    value={item.icon ?? ''}
                    onChange={(e) =>
                      setItem({ icon: (e.target.value || undefined) as SlidePointIcon | undefined })
                    }
                    className="rounded-lg border border-slate-200 px-2 py-2.5 text-xs"
                    aria-label={`要点${index + 1}のアイコン`}
                  >
                    <option value="">チェック（既定）</option>
                    {SLIDE_POINT_ICONS.map((icon) => (
                      <option key={icon} value={icon}>
                        {ICON_NAMES[icon]}
                      </option>
                    ))}
                  </select>
                  <div className="flex-1 space-y-1">
                    <input
                      type="text"
                      value={item.title}
                      maxLength={L.pointTitle}
                      onChange={(e) => setItem({ title: e.target.value })}
                      className={INPUT_CLASS}
                      placeholder="見出し（美濃囲い）"
                      aria-label={`要点${index + 1}の見出し`}
                    />
                    <input
                      type="text"
                      value={item.text}
                      maxLength={L.pointText}
                      onChange={(e) => setItem({ text: e.target.value })}
                      className={INPUT_CLASS}
                      placeholder="一行の説明（横からの攻めに強い）"
                      aria-label={`要点${index + 1}の説明`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onChange(removePointItem(draft, index))}
                    disabled={points.items.length <= L.minPoints}
                    className={REMOVE_BUTTON_CLASS}
                    aria-label={`要点${index + 1}をはずす`}
                  >
                    ×
                  </button>
                </div>
              )
            })}
          </div>
        </fieldset>
      )}

      {draft.layout === 'chart' && (
        <fieldset className={CARD_CLASS}>
          <legend className="sr-only">図解</legend>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={LABEL_CLASS} htmlFor="chart-title">
                図の見出し
              </label>
              <input
                id="chart-title"
                type="text"
                value={chart.title}
                maxLength={L.chartTitle}
                onChange={(e) => setChart({ title: e.target.value })}
                className={INPUT_CLASS}
                placeholder="組むのにかかる手数"
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="chart-note">
                注記（空なら「だいたいの目安」）
              </label>
              <input
                id="chart-note"
                type="text"
                value={chart.note ?? ''}
                maxLength={L.chartNote}
                onChange={(e) => setChart({ note: e.target.value })}
                className={INPUT_CLASS}
                placeholder="だいたいの目安"
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="chart-min">
                左端の言葉
              </label>
              <input
                id="chart-min"
                type="text"
                value={chart.minLabel}
                maxLength={L.chartScaleLabel}
                onChange={(e) => setChart({ minLabel: e.target.value })}
                className={INPUT_CLASS}
                placeholder="少ない"
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="chart-max">
                右端の言葉
              </label>
              <input
                id="chart-max"
                type="text"
                value={chart.maxLabel}
                maxLength={L.chartScaleLabel}
                onChange={(e) => setChart({ maxLabel: e.target.value })}
                className={INPUT_CLASS}
                placeholder="多い"
              />
            </div>
          </div>
          <div className="mt-3 mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">
              棒（{L.minBars}〜{L.maxBars}。長さは 0〜100 の目安）
            </span>
            <button
              type="button"
              onClick={() => onChange(addChartBar(draft))}
              disabled={chart.bars.length >= L.maxBars}
              className={SMALL_BUTTON_CLASS}
            >
              ＋ 棒を足す
            </button>
          </div>
          <div className="space-y-2">
            {chart.bars.map((bar, index) => {
              const setBar = (next: Partial<typeof bar>) =>
                setChart({
                  bars: chart.bars.map((b, i) => (i === index ? { ...b, ...next } : b)),
                })
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: 棒の番号そのものがキー
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={bar.label}
                    maxLength={L.chartBarLabel}
                    onChange={(e) => setBar({ label: e.target.value })}
                    className={`${INPUT_CLASS} max-w-[10rem]`}
                    placeholder="美濃囲い"
                    aria-label={`棒${index + 1}の名前`}
                  />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={bar.value}
                    onChange={(e) => setBar({ value: Number(e.target.value) })}
                    className="flex-1 accent-primary"
                    aria-label={`棒${index + 1}の長さ`}
                  />
                  <span className="w-8 text-right text-xs tabular-nums text-slate-500">
                    {bar.value}
                  </span>
                  <button
                    type="button"
                    onClick={() => onChange(removeChartBar(draft, index))}
                    disabled={chart.bars.length <= L.minBars}
                    className={REMOVE_BUTTON_CLASS}
                    aria-label={`棒${index + 1}をはずす`}
                  >
                    ×
                  </button>
                </div>
              )
            })}
          </div>
        </fieldset>
      )}
    </>
  )
}
