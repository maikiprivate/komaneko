/**
 * レッスンサービス（ユーザー向け、読み取り専用）
 */

import { isCourseVisibleToUsers, lessonHeartCost } from '@komaneko/shared'

import { AppError } from '../../shared/errors/AppError.js'
import type {
  CourseWithNested,
  LessonReadRepository,
  LessonWithProblems,
} from './lesson.repository.js'

/** コース進捗情報 */
export interface CourseProgress {
  courseId: string
  completedLessons: number
  totalLessons: number
  progressPercent: number
}

export class LessonService {
  constructor(private repository: LessonReadRepository) {}

  /**
   * 公開中のコース一覧を取得
   */
  async getAllCourses(): Promise<CourseWithNested[]> {
    return this.repository.findAllPublishedCourses()
  }

  /**
   * ユーザーの全コース進捗を取得
   */
  async getCoursesProgress(userId: string): Promise<CourseProgress[]> {
    const [courses, completedLessonIds] = await Promise.all([
      this.repository.findAllPublishedCourses(),
      this.repository.findCompletedLessonIds(userId),
    ])

    const completedSet = new Set(completedLessonIds)

    return courses.map((course) => {
      // コース内の全レッスンIDを取得
      const lessonIds = course.sections.flatMap((s) => s.lessons.map((l) => l.id))
      const totalLessons = lessonIds.length
      const completedLessons = lessonIds.filter((id) => completedSet.has(id)).length
      const progressPercent =
        totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0

      return {
        courseId: course.id,
        completedLessons,
        totalLessons,
        progressPercent,
      }
    })
  }

  /**
   * コースの詳細を取得（公開中のみ）
   */
  async getCourseById(id: string): Promise<CourseWithNested> {
    const course = await this.repository.findPublishedCourseById(id)

    if (!course) {
      throw new AppError('COURSE_NOT_FOUND')
    }

    return course
  }

  /**
   * レッスンの詳細を取得（親コースが公開中のみ）
   */
  async getLessonById(id: string): Promise<LessonWithProblems> {
    const lesson = await this.repository.findLessonById(id)

    if (!lesson) {
      throw new AppError('LESSON_NOT_FOUND')
    }

    // 親コースが公開されていない場合もエラー（下書き・アーカイブは出さない）
    if (!isCourseVisibleToUsers(lesson.section.course.status)) {
      throw new AppError('LESSON_NOT_FOUND')
    }

    return lesson
  }

  /**
   * レッスンの完了で使うハートの数（管理画面で決めた数。決めていなければ座学・おさらいは0、ほかは1）
   *
   * 完了の記録で使う。公開状態は問わない（記録は今までどおり受け付ける）。
   * レッスンがなければ LESSON_NOT_FOUND。
   */
  async lessonHeartCost(id: string): Promise<number> {
    const lesson = await this.repository.findLessonById(id)
    if (!lesson) {
      throw new AppError('LESSON_NOT_FOUND')
    }
    return lessonHeartCost(lesson.problems, lesson.kind, lesson.heartCost)
  }

  /**
   * 飛び級テストに合格して開いた章（コース）の ID
   */
  async getSkipUnlockedCourseIds(userId: string): Promise<string[]> {
    return this.repository.findSkipUnlockedCourseIds(userId)
  }

  /**
   * 飛び級で開いているレッスン（開いた章のレッスンのうち、まだ完了していないもの）
   *
   * 完了の扱いにはしない（あとからやり直すときは、ふつうにハートを使う）
   */
  getSkippedLessonIds(
    course: CourseWithNested,
    completedLessonIds: readonly string[],
    unlockedCourseIds: readonly string[],
  ): string[] {
    if (!unlockedCourseIds.includes(course.id)) return []
    const completed = new Set(completedLessonIds)
    return course.sections
      .flatMap((s) => s.lessons.map((l) => l.id))
      .filter((id) => !completed.has(id))
  }

  /**
   * ユーザーの完了済みレッスンID一覧を取得
   */
  async getCompletedLessonIds(userId: string): Promise<string[]> {
    return this.repository.findCompletedLessonIds(userId)
  }
}
