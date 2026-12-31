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

/** 一緒に消えるもの・行き先がなくなるものの一覧 */
export function describeDeleteImpact(impact: DeleteImpact): ImpactLine[] {
  const lines: ImpactLine[] = []
  if (impact.target === 'course') {
    lines.push({ label: '一緒に消えるセクション', value: `${impact.sectionCount}件`, warn: false })
  }
  if (impact.target !== 'lesson') {
    lines.push({ label: '一緒に消えるレッスン', value: `${impact.lessonCount}件`, warn: false })
  }
  lines.push({ label: '一緒に消える問題（ステップ）', value: `${impact.problemCount}件`, warn: false })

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
    label: '行き先がなくなる学習記録',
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
      label: '一緒に消える飛び級の受験記録',
      value: `${impact.skipTest.attemptCount}件`,
      warn: impact.skipTest.attemptCount > 0,
    })
    lines.push({
      label: '飛び級でこの章を開いた人（開いた状態が消える）',
      value: `${impact.skipTest.unlockCount}人`,
      warn: impact.skipTest.unlockCount > 0,
    })
  }
  lines.push({
    label: '関わるご意見（「消えたレッスン」になる）',
    value: `${impact.feedbackCount}件`,
    warn: impact.feedbackCount > 0,
  })
  return lines
}

/** 影響があるときに勧める文（なければ null） */
export function deleteRecommendation(impact: DeleteImpact): string | null {
  if (!impact.hasUserImpact) return null
  if (impact.target === 'course') {
    return '利用者の記録に関わります。消さずに「下書き」か「アーカイブ」にすると、アプリには出なくなり、記録も残ります。'
  }
  return `利用者の記録に関わります。消すと元に戻せません。アプリに出したくないだけなら、コースを「下書き」か「アーカイブ」にしてください（${targetLabel(impact.target)}ごとの公開状態はありません）。`
}
