/**
 * 削除の確認に出す文（API の DeleteImpact から作る）
 */

import type { DeleteImpact } from '../../api/lesson'

const TARGET_LABEL: Record<DeleteImpact['target'], string> = {
  course: 'コース',
  section: 'セクション',
  lesson: 'レッスン',
}

export function targetLabel(target: DeleteImpact['target']): string {
  return TARGET_LABEL[target]
}

export interface ImpactLine {
  label: string
  value: string
  /** 利用者に関わる（目立たせる） */
  warn: boolean
}

/** 一緒に消えるもの・残るもの（取り込み直せば戻るもの）の一覧 */
export function describeDeleteImpact(impact: DeleteImpact): ImpactLine[] {
  const lines: ImpactLine[] = []
  if (impact.target === 'course') {
    lines.push({ label: '一緒に消えるセクション', value: `${impact.sectionCount}件`, warn: false })
  }
  if (impact.target !== 'lesson') {
    lines.push({ label: '一緒に消えるレッスン', value: `${impact.lessonCount}件`, warn: false })
  }
  lines.push({
    label: '一緒に消える問題（ステップ）',
    value: `${impact.problemCount}件`,
    warn: false,
  })

  if (impact.target === 'lesson') {
    lines.push({
      label: 'このレッスンを終えた人',
      value: `${impact.learnersCompleted}人`,
      warn: impact.learnersCompleted > 0,
    })
  } else {
    lines.push({
      label: `この${targetLabel(impact.target)}を進めている人（1つ以上終えた）`,
      value: `${impact.learnersStarted}人`,
      warn: impact.learnersStarted > 0,
    })
    lines.push({
      label: `この${targetLabel(impact.target)}をすべて終えた人`,
      value: `${impact.learnersCompleted}人`,
      warn: impact.learnersCompleted > 0,
    })
  }
  lines.push({
    label: '残る学習記録（同じ内容を取り込めば戻る）',
    value: `${impact.lessonRecordCount}件`,
    warn: impact.lessonRecordCount > 0,
  })

  if (impact.target === 'course') {
    lines.push({
      label: '一緒に消える飛び級の問題',
      value: `${impact.skipTest.problemCount}問`,
      warn: false,
    })
    lines.push({
      label: '一緒に消える飛び級の受験記録（戻らない）',
      value: `${impact.skipTest.attemptCount}件`,
      warn: impact.skipTest.attemptCount > 0,
    })
    lines.push({
      label: '飛び級でこの章を開いた人（開いた状態が消え、戻らない）',
      value: `${impact.skipTest.unlockCount}人`,
      warn: impact.skipTest.unlockCount > 0,
    })
  }
  lines.push({
    label: '関わるご意見（残る。取り込めばレッスンに戻る）',
    value: `${impact.feedbackCount}件`,
    warn: impact.feedbackCount > 0,
  })
  return lines
}

/** 影響があるときに勧める文（なければ null） */
export function deleteRecommendation(impact: DeleteImpact): string | null {
  if (!impact.hasUserImpact) return null
  const restore =
    '消しても学習記録は残り、同じ内容を取り込めば戻ります（消す前に書き出しておいてください）。ただ、取り込み直すまでは、利用者には終えたレッスンが消えたように見えます。'
  if (impact.target === 'course') {
    return `利用者の記録に関わります。${restore}飛び級の受験記録・開いた状態は戻りません。消さずに「下書き」か「アーカイブ」にすると、アプリには出なくなり、記録もそのまま残ります。`
  }
  return `利用者の記録に関わります。${restore}アプリに出したくないだけなら、コースを「下書き」か「アーカイブ」にしてください（${targetLabel(impact.target)}ごとの公開状態はありません）。`
}
