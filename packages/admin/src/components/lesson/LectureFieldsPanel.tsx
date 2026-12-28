/**
 * 説明・クイズの文の編集（盤の下）
 *
 * - 説明: タイトル、本文（駒猫のせりふ）
 * - クイズ: 問い、選択肢 2〜4（正解を1つ選ぶ）、解説
 */

import { LESSON_STEP_LIMITS } from '@komaneko/shared'

import {
  type LectureDraft,
  type LectureStepType,
  addChoice,
  removeChoice,
} from '../../lib/lesson/lectureStep'

const INPUT_CLASS =
  'w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors'
const CARD_CLASS = 'bg-white rounded-xl p-4 shadow-sm border border-slate-200'
const LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-2'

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
