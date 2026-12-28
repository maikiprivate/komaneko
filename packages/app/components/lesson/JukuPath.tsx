/**
 * 駒塾の「すごろくの道」
 *
 * セクションごとに帯を出し、その下にレッスンの丸を左右にずらして並べる。
 * 配置の計算は lib/lesson/pathLayout.ts（テスト済み）。ここは描くだけ。
 *
 * 指す問題を含まないレッスン（座学）は、丸に本のマークを描き、名前の下に「ハートなし」を出す。
 */

import { useMemo } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'

import { BookIcon, CheckIcon, LockIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { spacing } from '@/constants/Theme'
import type { CourseDetailData, LessonSummary } from '@/lib/api/lesson'
import { pieceTypeForLessonTitle } from '@/lib/lesson/continueLesson'
import {
  PATH_SIZES,
  type PathLayout,
  type PathNodeLayout,
  computeLessonStatuses,
  layoutPathSection,
} from '@/lib/lesson/pathLayout'
import { getPieceImage } from '@/lib/shogi/pieceImages'

const { palette } = Colors
const peekImage = require('@/assets/images/character/peek.png')

interface JukuPathProps {
  course: CourseDetailData
  width: number
  onLessonPress: (lesson: LessonSummary) => void
}

export function JukuPath({ course, width, onLessonPress }: JukuPathProps) {
  const sections = useMemo(() => {
    const statuses = computeLessonStatuses(course)
    let startIndex = 0
    let peekShown = false
    return course.sections.map((section, index) => {
      const layout = layoutPathSection(
        section.lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          status: statuses.get(lesson.id) ?? 'locked',
          ...(isLectureLesson(lesson) && { note: LECTURE_NOTE }),
        })),
        { width, startIndex },
      )
      startIndex += section.lessons.length
      // 駒猫は最初のいまのレッスンの横だけ
      const withPeek: PathLayout = peekShown ? { ...layout, peek: null } : layout
      if (layout.peek) peekShown = true
      return { section, number: index + 1, layout: withPeek }
    })
  }, [course, width])

  const lessonsById = useMemo(
    () => new Map(course.sections.flatMap((s) => s.lessons).map((l) => [l.id, l])),
    [course],
  )

  return (
    <View>
      {sections.map(({ section, number, layout }) => (
        <View key={section.id}>
          <View style={styles.band}>
            <Text style={styles.bandTitle} numberOfLines={1}>
              セクション{number} ・ {section.title}
            </Text>
            <Text style={styles.bandCount}>{section.lessons.length} レッスン</Text>
          </View>
          {layout.nodes.length === 0 ? (
            <Text style={styles.empty}>準備中</Text>
          ) : (
            <View style={{ width, height: layout.height }}>
              {layout.dots.map((dot) => (
                <View
                  key={`${dot.x}-${dot.y}`}
                  style={[
                    styles.dot,
                    { left: dot.x - layout.dotSize / 2, top: dot.y - layout.dotSize / 2 },
                  ]}
                />
              ))}
              {layout.peek && (
                <Image
                  source={peekImage}
                  resizeMode="contain"
                  style={[
                    styles.peek,
                    {
                      left: layout.peek.x,
                      top: layout.peek.y,
                      width: layout.peek.width,
                      height: layout.peek.height,
                    },
                  ]}
                />
              )}
              {layout.nodes.map((node) => {
                const lesson = lessonsById.get(node.id)
                if (!lesson) return null
                return (
                  <PathNode
                    key={node.id}
                    node={node}
                    isLecture={isLectureLesson(lesson)}
                    onPress={() => onLessonPress(lesson)}
                  />
                )
              })}
            </View>
          )}
        </View>
      ))}
    </View>
  )
}

/** 座学（指す問題なし。ハートを使わない）か。古いサーバーは usesHearts を返さない＝指す問題 */
function isLectureLesson(lesson: LessonSummary): boolean {
  return lesson.usesHearts === false
}

const LECTURE_NOTE = 'ハートなし'

function PathNode({
  node,
  isLecture,
  onPress,
}: { node: PathNodeLayout; isLecture: boolean; onPress: () => void }) {
  const piece = getPieceImage(pieceTypeForLessonTitle(node.title) ?? 'fu')
  const a11yKind = isLecture ? '（座学・ハートなし）' : ''
  const note = node.noteRect ? (
    <View
      style={[
        styles.abs,
        styles.note,
        {
          left: node.noteRect.x,
          top: node.noteRect.y,
          width: node.noteRect.width,
          height: node.noteRect.height,
        },
      ]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <BookIcon size={12} color={palette.orangeInk} strokeWidth={2.6} />
      <Text style={styles.noteText} numberOfLines={1}>
        {node.note}
      </Text>
    </View>
  ) : null

  if (node.status === 'current') {
    const outer = node.node.width
    return (
      <>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${node.title}${a11yKind} をはじめる`}
          style={({ pressed }) => [
            styles.abs,
            { left: node.node.x, top: node.node.y, width: outer, height: node.node.height },
            pressed && styles.pressed,
          ]}
        >
          <View
            style={[styles.currentStep, { top: PATH_SIZES.currentRing + PATH_SIZES.currentStep }]}
          />
          <View style={styles.currentRing} />
          <View style={styles.currentFace}>
            {isLecture ? (
              <BookIcon size={40} color={palette.white} strokeWidth={2.4} />
            ) : (
              <Image source={piece} style={styles.currentPiece} resizeMode="contain" />
            )}
          </View>
        </Pressable>
        {node.pill && (
          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`${node.title} をはじめる`}
            style={({ pressed }) => [
              styles.abs,
              styles.pill,
              {
                left: node.pill?.x,
                top: node.pill?.y,
                width: node.pill?.width,
                height: node.pill?.height,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.pillText}>はじめる</Text>
          </Pressable>
        )}
        {note}
      </>
    )
  }

  const done = node.status === 'done'
  return (
    <>
      <Pressable
        onPress={done ? onPress : undefined}
        disabled={!done}
        accessibilityRole="button"
        accessibilityLabel={`${node.title}${a11yKind}（${done ? 'クリア済み' : 'ロック中'}）`}
        accessibilityState={{ disabled: !done }}
        style={({ pressed }) => [
          styles.abs,
          { left: node.node.x, top: node.node.y, width: node.size, height: node.node.height },
          pressed && styles.pressed,
        ]}
      >
        {done && <View style={styles.doneStep} />}
        <View style={[styles.smallFace, done ? styles.doneFace : styles.lockedFace]}>
          {isLecture ? (
            <BookIcon
              size={30}
              color={done ? palette.orangeInk : palette.inkFaint}
              strokeWidth={2.4}
            />
          ) : (
            <Image
              source={piece}
              style={[styles.smallPiece, !done && styles.lockedPiece]}
              resizeMode="contain"
            />
          )}
        </View>
        <View style={[styles.badge, done ? styles.doneBadge : styles.lockBadge]}>
          {done ? (
            <CheckIcon size={14} strokeWidth={3.5} />
          ) : (
            <LockIcon size={12} strokeWidth={3} />
          )}
        </View>
      </Pressable>
      {node.label && (
        <Text
          numberOfLines={1}
          style={[
            styles.abs,
            styles.label,
            { color: done ? palette.inkSub : palette.inkMute },
            { left: node.label.x, top: node.label.y, width: node.label.width },
          ]}
        >
          {node.title}
        </Text>
      )}
      {note}
    </>
  )
}

const SMALL = PATH_SIZES.node
const CURRENT = PATH_SIZES.currentNode
const RING = PATH_SIZES.currentRing

const styles = StyleSheet.create({
  band: {
    marginHorizontal: spacing.screen,
    height: 44,
    borderRadius: 14,
    backgroundColor: palette.orangeSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 8,
  },
  bandTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '900',
    color: palette.orangeText,
  },
  bandCount: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.orangeText,
  },
  empty: {
    textAlign: 'center',
    color: palette.inkSub,
    marginVertical: 24,
  },
  abs: {
    position: 'absolute',
  },
  pressed: {
    transform: [{ translateY: 2 }],
  },
  dot: {
    position: 'absolute',
    width: PATH_SIZES.dot,
    height: PATH_SIZES.dot,
    borderRadius: PATH_SIZES.dot / 2,
    backgroundColor: palette.cardStep,
  },
  peek: {
    position: 'absolute',
  },
  // いまのレッスン: 88px のオレンジ＋白いふち5＋外側の輪4＋下の段9
  currentStep: {
    position: 'absolute',
    left: RING,
    width: CURRENT,
    height: CURRENT,
    borderRadius: CURRENT / 2,
    backgroundColor: palette.orangeDeep,
  },
  currentRing: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: CURRENT + RING * 2,
    height: CURRENT + RING * 2,
    borderRadius: CURRENT / 2 + RING,
    backgroundColor: palette.orange,
  },
  currentFace: {
    position: 'absolute',
    left: RING,
    top: RING,
    width: CURRENT,
    height: CURRENT,
    borderRadius: CURRENT / 2,
    borderWidth: 5,
    borderColor: palette.white,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentPiece: {
    width: 44,
    height: 46,
  },
  pill: {
    borderRadius: 999,
    backgroundColor: palette.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    color: palette.white,
    fontSize: 14,
    fontWeight: '900',
  },
  // 済み・ロック: 68px
  doneStep: {
    position: 'absolute',
    left: 0,
    top: PATH_SIZES.nodeStep,
    width: SMALL,
    height: SMALL,
    borderRadius: SMALL / 2,
    backgroundColor: palette.greenStep,
  },
  smallFace: {
    width: SMALL,
    height: SMALL,
    borderRadius: SMALL / 2,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneFace: {
    backgroundColor: palette.white,
    borderColor: palette.green,
  },
  lockedFace: {
    backgroundColor: palette.lockFill,
    borderColor: palette.lockLine,
  },
  smallPiece: {
    width: 34,
    height: 36,
  },
  lockedPiece: {
    opacity: 0.4,
    // グレーにする（効かない環境では透明度だけになる）
    filter: 'grayscale(1)',
  },
  badge: {
    position: 'absolute',
    right: -PATH_SIZES.badgeOverflowX,
    top: SMALL + PATH_SIZES.badgeOverflowY - 24,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBadge: {
    backgroundColor: palette.green,
    borderColor: palette.white,
  },
  lockBadge: {
    backgroundColor: palette.inkFaint,
    borderColor: palette.cream,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 999,
    backgroundColor: palette.orangeTint,
  },
  noteText: {
    fontSize: 11,
    fontWeight: '700',
    color: palette.orangeInk,
  },
})
