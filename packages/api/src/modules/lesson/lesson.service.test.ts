/**
 * レッスンサービスのテスト（TDD）
 * ユーザー向け読み取り専用API
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  CourseWithNested,
  LessonReadRepository,
  LessonWithProblems,
} from './lesson.repository.js'
import { LessonService } from './lesson.service.js'

describe('LessonService', () => {
  let service: LessonService
  let mockRepository: LessonReadRepository

  const mockDate = new Date('2025-01-01T00:00:00Z')

  const createMockCourse = (overrides: Partial<CourseWithNested> = {}): CourseWithNested => ({
    id: 'course-1',
    key: 'course-key-1',
    order: 1,
    title: '駒の動かし方',
    description: '基本的な駒の動き',
    status: 'published',
    skipTestEnabled: false,
    createdAt: mockDate,
    updatedAt: mockDate,
    sections: [
      {
        id: 'section-1',
        key: 'section-key-1',
        order: 1,
        title: '歩の動かし方',
        courseId: 'course-1',
        createdAt: mockDate,
        updatedAt: mockDate,
        lessons: [
          {
            id: 'lesson-1',
            key: 'lesson-key-1',
            order: 1,
            title: '歩を前に進める',
            kind: 'normal',
            heartCost: null,
            sectionId: 'section-1',
            createdAt: mockDate,
            updatedAt: mockDate,
            problems: [
              {
                id: 'problem-1',
                order: 1,
                sfen: '9/9/9/9/9/9/9/9/4P4 b - 1',
                playerTurn: 'black',
                moveTree: [],
                instruction: '歩を前に進めましょう',
                explanation: '',
                type: 'move',
                content: null,
                lessonId: 'lesson-1',
                createdAt: mockDate,
                updatedAt: mockDate,
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  })

  const createMockLesson = (overrides: Partial<LessonWithProblems> = {}): LessonWithProblems => ({
    id: 'lesson-1',
    key: 'lesson-key-1',
    order: 1,
    title: '歩を前に進める',
    kind: 'normal',
    heartCost: null,
    sectionId: 'section-1',
    createdAt: mockDate,
    updatedAt: mockDate,
    problems: [
      {
        id: 'problem-1',
        order: 1,
        sfen: '9/9/9/9/9/9/9/9/4P4 b - 1',
        playerTurn: 'black',
        moveTree: [],
        instruction: '歩を前に進めましょう',
        explanation: '',
        type: 'move',
        content: null,
        lessonId: 'lesson-1',
        createdAt: mockDate,
        updatedAt: mockDate,
      },
    ],
    section: {
      id: 'section-1',
      key: 'section-key-1',
      order: 1,
      title: '歩の動かし方',
      courseId: 'course-1',
      createdAt: mockDate,
      updatedAt: mockDate,
      course: {
        id: 'course-1',
        key: 'course-key-1',
        order: 1,
        title: '駒の動かし方',
        description: '基本的な駒の動き',
        status: 'published',
        skipTestEnabled: false,
        createdAt: mockDate,
        updatedAt: mockDate,
      },
    },
    ...overrides,
  })

  beforeEach(() => {
    mockRepository = {
      findAllPublishedCourses: vi.fn(),
      findPublishedCourseById: vi.fn(),
      findLessonById: vi.fn(),
      findCompletedLessonIds: vi.fn(),
      findSkipUnlockedCourseIds: vi.fn(),
    }
    service = new LessonService(mockRepository)
  })

  describe('getAllCourses', () => {
    it('公開中のコース一覧を取得できる', async () => {
      const mockCourses = [
        createMockCourse(),
        createMockCourse({ id: 'course-2', title: '持ち駒の使い方' }),
      ]
      vi.mocked(mockRepository.findAllPublishedCourses).mockResolvedValue(mockCourses)

      const result = await service.getAllCourses()

      expect(result).toHaveLength(2)
      expect(result[0]!.id).toBe('course-1')
      expect(result[0]!.title).toBe('駒の動かし方')
      expect(result[1]!.id).toBe('course-2')
      expect(mockRepository.findAllPublishedCourses).toHaveBeenCalled()
    })

    it('コースが存在しない場合は空配列を返す', async () => {
      vi.mocked(mockRepository.findAllPublishedCourses).mockResolvedValue([])

      const result = await service.getAllCourses()

      expect(result).toHaveLength(0)
    })
  })

  describe('getCourseById', () => {
    it('公開中のコースを取得できる', async () => {
      const mockCourse = createMockCourse()
      vi.mocked(mockRepository.findPublishedCourseById).mockResolvedValue(mockCourse)

      const result = await service.getCourseById('course-1')

      expect(result.id).toBe('course-1')
      expect(result.title).toBe('駒の動かし方')
      expect(result.sections).toHaveLength(1)
      expect(mockRepository.findPublishedCourseById).toHaveBeenCalledWith('course-1')
    })

    it('存在しないコースの場合はCOURSE_NOT_FOUNDエラーをスローする', async () => {
      vi.mocked(mockRepository.findPublishedCourseById).mockResolvedValue(null)

      await expect(service.getCourseById('non-existent')).rejects.toMatchObject({
        code: 'COURSE_NOT_FOUND',
      })
    })
  })

  describe('getLessonById', () => {
    it('公開中コースのレッスンを取得できる', async () => {
      const mockLesson = createMockLesson()
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(mockLesson)

      const result = await service.getLessonById('lesson-1')

      expect(result.id).toBe('lesson-1')
      expect(result.title).toBe('歩を前に進める')
      expect(result.problems).toHaveLength(1)
      expect(mockRepository.findLessonById).toHaveBeenCalledWith('lesson-1')
    })

    it('存在しないレッスンの場合はLESSON_NOT_FOUNDエラーをスローする', async () => {
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(null)

      await expect(service.getLessonById('non-existent')).rejects.toMatchObject({
        code: 'LESSON_NOT_FOUND',
      })
    })

    it('親コースが非公開の場合はLESSON_NOT_FOUNDエラーをスローする', async () => {
      const mockLesson = createMockLesson()
      mockLesson.section.course.status = 'draft'
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(mockLesson)

      await expect(service.getLessonById('lesson-1')).rejects.toMatchObject({
        code: 'LESSON_NOT_FOUND',
      })
    })
  })
  describe('lessonHeartCost', () => {
    type Step = LessonWithProblems['problems'][number]
    const slide: Step = {
      ...(createMockLesson().problems[0] as Step),
      id: 'slide-1',
      type: 'slide',
      content: { title: '囲いとは', body: '王を守る形にゃ' },
    }

    it('指す問題を含むレッスンはハートを使う', async () => {
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(
        createMockLesson({ problems: [slide, ...createMockLesson().problems] }),
      )
      await expect(service.lessonHeartCost('lesson-1')).resolves.toBe(1)
    })

    it('説明とクイズだけのレッスンはハートを使わない', async () => {
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(
        createMockLesson({ problems: [slide, { ...slide, id: 'quiz-1', type: 'quiz' }] }),
      )
      await expect(service.lessonHeartCost('lesson-1')).resolves.toBe(0)
    })

    it('おさらいのレッスンは、指す問題があってもハートを使わない', async () => {
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(
        createMockLesson({ kind: 'review', problems: [slide, ...createMockLesson().problems] }),
      )
      await expect(service.lessonHeartCost('lesson-1')).resolves.toBe(0)
    })

    it('非公開のコースのレッスンでも判断する', async () => {
      const lesson = createMockLesson({ problems: [slide] })
      lesson.section.course.status = 'draft'
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(lesson)
      await expect(service.lessonHeartCost('lesson-1')).resolves.toBe(0)
    })

    it('管理画面で決めた数があればそれを使う（0・2）', async () => {
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(createMockLesson({ heartCost: 2 }))
      await expect(service.lessonHeartCost('lesson-1')).resolves.toBe(2)
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(createMockLesson({ heartCost: 0 }))
      await expect(service.lessonHeartCost('lesson-1')).resolves.toBe(0)
    })

    it('座学だけのレッスンでも、決めた数があれば使う', async () => {
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(
        createMockLesson({ heartCost: 1, problems: [slide] }),
      )
      await expect(service.lessonHeartCost('lesson-1')).resolves.toBe(1)
    })

    it('存在しないレッスンはLESSON_NOT_FOUND', async () => {
      vi.mocked(mockRepository.findLessonById).mockResolvedValue(null)
      await expect(service.lessonHeartCost('x')).rejects.toMatchObject({
        code: 'LESSON_NOT_FOUND',
      })
    })
  })

  describe('飛び級', () => {
    it('getSkipUnlockedCourseIds: 飛び級で開いた章の ID を返す', async () => {
      vi.mocked(mockRepository.findSkipUnlockedCourseIds).mockResolvedValue(['course-1'])
      await expect(service.getSkipUnlockedCourseIds('user-1')).resolves.toEqual(['course-1'])
      expect(mockRepository.findSkipUnlockedCourseIds).toHaveBeenCalledWith('user-1')
    })

    it('getSkippedLessonIds: 開いた章なら、完了していないレッスンを返す（完了は含めない）', () => {
      const course = createMockCourse()
      const lessonIds = course.sections.flatMap((s) => s.lessons.map((l) => l.id))
      expect(service.getSkippedLessonIds(course, [], ['course-1'])).toEqual(lessonIds)
      expect(service.getSkippedLessonIds(course, [lessonIds[0] as string], ['course-1'])).toEqual(
        lessonIds.slice(1),
      )
    })

    it('getSkippedLessonIds: 開いていない章なら空', () => {
      expect(service.getSkippedLessonIds(createMockCourse(), [], ['course-9'])).toEqual([])
    })
  })
})
