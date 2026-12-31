/**
 * レッスン管理サービス（ビジネスロジック）
 */

import { normalizeLessonStepType, validateLessonStepContent } from '@komaneko/shared'
import type { Course, Lesson, LessonProblem, Section } from '@prisma/client'

import { AppError } from '../../../shared/errors/AppError.js'
import { type DeleteImpact, NO_SKIP_TEST, buildDeleteImpact } from './lesson.impact.js'
import type { CourseWithNested, LessonRepository } from './lesson.repository.js'
import type {
  CreateCourseInput,
  CreateLessonInput,
  CreateProblemInput,
  CreateSectionInput,
  UpdateCourseInput,
  UpdateLessonInput,
  UpdateProblemInput,
  UpdateSectionInput,
} from './lesson.schema.js'

export class LessonService {
  constructor(private repository: LessonRepository) {}

  // ===========================================================================
  // Course
  // ===========================================================================

  async getAllCourses(): Promise<CourseWithNested[]> {
    return this.repository.findAllCourses()
  }

  async createCourse(input: CreateCourseInput): Promise<Course> {
    const maxOrder = await this.repository.getMaxCourseOrder()
    return this.repository.createCourse({
      ...input,
      order: maxOrder + 1,
    })
  }

  async updateCourse(id: string, input: UpdateCourseInput): Promise<Course> {
    const course = await this.repository.findCourseById(id)
    if (!course) {
      throw new AppError('COURSE_NOT_FOUND')
    }
    return this.repository.updateCourse(id, input)
  }

  async deleteCourse(id: string): Promise<void> {
    const course = await this.repository.findCourseById(id)
    if (!course) {
      throw new AppError('COURSE_NOT_FOUND')
    }
    await this.repository.deleteCourse(id)
  }

  async reorderCourses(orderedIds: string[]): Promise<void> {
    // 全コースを取得してIDの存在確認
    const courses = await this.repository.findAllCourses()
    const courseIds = new Set(courses.map((c) => c.id))
    for (const id of orderedIds) {
      if (!courseIds.has(id)) {
        throw new AppError('COURSE_NOT_FOUND')
      }
    }
    await this.repository.reorderCourses(orderedIds)
  }

  // ===========================================================================
  // Section
  // ===========================================================================

  async createSection(input: CreateSectionInput): Promise<Section> {
    // 親コースの存在確認
    const course = await this.repository.findCourseById(input.courseId)
    if (!course) {
      throw new AppError('COURSE_NOT_FOUND')
    }

    const maxOrder = await this.repository.getMaxSectionOrder(input.courseId)
    return this.repository.createSection({
      ...input,
      order: maxOrder + 1,
    })
  }

  async updateSection(id: string, input: UpdateSectionInput): Promise<Section> {
    const section = await this.repository.findSectionById(id)
    if (!section) {
      throw new AppError('SECTION_NOT_FOUND')
    }
    return this.repository.updateSection(id, input)
  }

  async deleteSection(id: string): Promise<void> {
    const section = await this.repository.findSectionById(id)
    if (!section) {
      throw new AppError('SECTION_NOT_FOUND')
    }
    await this.repository.deleteSection(id)
  }

  async reorderSections(courseId: string, orderedIds: string[]): Promise<void> {
    const course = await this.repository.findCourseById(courseId)
    if (!course) {
      throw new AppError('COURSE_NOT_FOUND')
    }
    // 渡されたIDが全てこのコースに属しているか検証
    const courseSectionIds = new Set(course.sections.map((s) => s.id))
    for (const id of orderedIds) {
      if (!courseSectionIds.has(id)) {
        throw new AppError('SECTION_NOT_FOUND')
      }
    }
    await this.repository.reorderSections(courseId, orderedIds)
  }

  // ===========================================================================
  // Lesson
  // ===========================================================================

  async createLesson(input: CreateLessonInput): Promise<Lesson> {
    // 親セクションの存在確認
    const section = await this.repository.findSectionById(input.sectionId)
    if (!section) {
      throw new AppError('SECTION_NOT_FOUND')
    }

    const maxOrder = await this.repository.getMaxLessonOrder(input.sectionId)
    return this.repository.createLesson({
      ...input,
      order: maxOrder + 1,
    })
  }

  async updateLesson(id: string, input: UpdateLessonInput): Promise<Lesson> {
    const lesson = await this.repository.findLessonById(id)
    if (!lesson) {
      throw new AppError('LESSON_NOT_FOUND')
    }
    return this.repository.updateLesson(id, input)
  }

  async deleteLesson(id: string): Promise<void> {
    const lesson = await this.repository.findLessonById(id)
    if (!lesson) {
      throw new AppError('LESSON_NOT_FOUND')
    }
    await this.repository.deleteLesson(id)
  }

  async reorderLessons(sectionId: string, orderedIds: string[]): Promise<void> {
    const section = await this.repository.findSectionById(sectionId)
    if (!section) {
      throw new AppError('SECTION_NOT_FOUND')
    }
    // 渡されたIDが全てこのセクションに属しているか検証
    const sectionLessonIds = new Set(section.lessons.map((l) => l.id))
    for (const id of orderedIds) {
      if (!sectionLessonIds.has(id)) {
        throw new AppError('LESSON_NOT_FOUND')
      }
    }
    await this.repository.reorderLessons(sectionId, orderedIds)
  }

  // ===========================================================================
  // Problem
  // ===========================================================================

  async getProblem(id: string): Promise<LessonProblem> {
    const problem = await this.repository.findProblemById(id)
    if (!problem) {
      throw new AppError('PROBLEM_NOT_FOUND')
    }
    return problem
  }

  async createProblem(input: CreateProblemInput): Promise<LessonProblem> {
    // 親レッスンの存在確認
    const lesson = await this.repository.findLessonById(input.lessonId)
    if (!lesson) {
      throw new AppError('LESSON_NOT_FOUND')
    }

    const maxOrder = await this.repository.getMaxProblemOrder(input.lessonId)
    return this.repository.createProblem({
      ...input,
      order: maxOrder + 1,
    })
  }

  async updateProblem(id: string, input: UpdateProblemInput): Promise<LessonProblem> {
    const problem = await this.repository.findProblemById(id)
    if (!problem) {
      throw new AppError('PROBLEM_NOT_FOUND')
    }

    // 種類と中身は、変えないほうを今の値で補って検査する。
    // 種類だけを変えたときは中身を消す（move にした・別の種類にしたときに古い中身を残さない）
    const type = input.type ?? normalizeLessonStepType(problem.type)
    const typeChanged = input.type !== undefined && input.type !== problem.type
    const content =
      input.content !== undefined ? input.content : typeChanged ? null : problem.content
    const errors = validateLessonStepContent(type, content ?? null)
    if (errors.length > 0) {
      throw new AppError('INVALID_INPUT', { errors: { content: errors } })
    }

    return this.repository.updateProblem(id, {
      ...input,
      ...((input.type !== undefined || input.content !== undefined) && {
        type,
        content: (content ?? null) as UpdateProblemInput['content'],
      }),
    })
  }

  async deleteProblem(id: string): Promise<void> {
    const problem = await this.repository.findProblemById(id)
    if (!problem) {
      throw new AppError('PROBLEM_NOT_FOUND')
    }
    await this.repository.deleteProblem(id)
  }

  async reorderProblems(lessonId: string, orderedIds: string[]): Promise<void> {
    const lesson = await this.repository.findLessonById(lessonId)
    if (!lesson) {
      throw new AppError('LESSON_NOT_FOUND')
    }
    // 渡されたIDが全てこのレッスンに属しているか検証
    const lessonProblemIds = new Set(lesson.problems.map((p) => p.id))
    for (const id of orderedIds) {
      if (!lessonProblemIds.has(id)) {
        throw new AppError('PROBLEM_NOT_FOUND')
      }
    }
    await this.repository.reorderProblems(lessonId, orderedIds)
  }

  // ===========================================================================
  // 削除の影響（読み取りだけ）
  // ===========================================================================

  /** コースを消したときの影響（セクション・レッスン・問題・学習記録・飛び級・ご意見） */
  async getCourseDeleteImpact(id: string): Promise<DeleteImpact> {
    const course = await this.repository.findCourseById(id)
    if (!course) {
      throw new AppError('COURSE_NOT_FOUND')
    }
    const lessons = course.sections.flatMap((s) => s.lessons)
    const lessonIds = lessons.map((l) => l.id)
    const [records, skipTest, feedbackCount] = await Promise.all([
      this.repository.findLessonRecordUsers(lessonIds),
      this.repository.countSkipTestForCourse(id),
      this.repository.countFeedbackForLessons(lessonIds),
    ])
    return buildDeleteImpact({
      target: 'course',
      id,
      title: course.title,
      sectionCount: course.sections.length,
      lessonIds,
      problemCount: lessons.reduce((sum, l) => sum + l.problems.length, 0),
      records,
      skipTest,
      feedbackCount,
    })
  }

  /** セクションを消したときの影響 */
  async getSectionDeleteImpact(id: string): Promise<DeleteImpact> {
    const section = await this.repository.findSectionById(id)
    if (!section) {
      throw new AppError('SECTION_NOT_FOUND')
    }
    const lessonIds = section.lessons.map((l) => l.id)
    const [records, feedbackCount] = await Promise.all([
      this.repository.findLessonRecordUsers(lessonIds),
      this.repository.countFeedbackForLessons(lessonIds),
    ])
    return buildDeleteImpact({
      target: 'section',
      id,
      title: section.title,
      sectionCount: 1,
      lessonIds,
      problemCount: section.lessons.reduce((sum, l) => sum + l.problems.length, 0),
      records,
      skipTest: NO_SKIP_TEST,
      feedbackCount,
    })
  }

  /** レッスンを消したときの影響 */
  async getLessonDeleteImpact(id: string): Promise<DeleteImpact> {
    const lesson = await this.repository.findLessonById(id)
    if (!lesson) {
      throw new AppError('LESSON_NOT_FOUND')
    }
    const [records, feedbackCount] = await Promise.all([
      this.repository.findLessonRecordUsers([id]),
      this.repository.countFeedbackForLessons([id]),
    ])
    return buildDeleteImpact({
      target: 'lesson',
      id,
      title: lesson.title,
      sectionCount: 0,
      lessonIds: [id],
      problemCount: lesson.problems.length,
      records,
      skipTest: NO_SKIP_TEST,
      feedbackCount,
    })
  }
}
