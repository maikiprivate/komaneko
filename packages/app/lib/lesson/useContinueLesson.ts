/**
 * ホームの「つづきから」のデータを取るフック
 *
 * 画面にフォーカスするたびに取り直す（レッスンを終えて戻ったときに次のレッスンへ進めるため）。
 * 取り直している間は前の結果を出したままにする。
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'

import { getCourse, getCourses } from '../api/lesson'
import { type ContinueLesson, findContinueLesson, pickCourseToContinue } from './continueLesson'
import { readSelectedCourseId } from './selectedCourse'

export type ContinueLessonState =
  | { status: 'loading' }
  | { status: 'error' }
  /** 全部終えた（またはコースがない） */
  | { status: 'done' }
  | { status: 'ready'; lesson: ContinueLesson }

export function useContinueLesson(): ContinueLessonState {
  const [state, setState] = useState<ContinueLessonState>({ status: 'loading' })
  const hasDataRef = useRef(false)

  useFocusEffect(
    useCallback(() => {
      let cancelled = false
      const load = async () => {
        try {
          // 駒塾で選んだコースを優先する（駒塾の道と同じコースを出す）
          const [courses, selectedId] = await Promise.all([getCourses(), readSelectedCourseId()])
          const course = pickCourseToContinue(courses, selectedId)
          if (!course) {
            if (!cancelled) setState({ status: 'done' })
            hasDataRef.current = true
            return
          }
          const detail = await getCourse(course.id)
          const lesson = findContinueLesson(detail)
          if (cancelled) return
          setState(lesson ? { status: 'ready', lesson } : { status: 'done' })
          hasDataRef.current = true
        } catch {
          // 一度でも取れていれば前の結果を出したままにする
          if (!cancelled && !hasDataRef.current) setState({ status: 'error' })
        }
      }
      load()
      return () => {
        cancelled = true
      }
    }, []),
  )

  return state
}
