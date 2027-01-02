/**
 * 駒塾のヘッダー下のコースのボタンと、コースを切り替えるシート
 *
 * コースが2つ以上あるときだけ ⌄ を出して押せるようにする。
 * シートの本物のコースの下には「近日公開」のコースを押せない見た目で並べる（lib/lesson/comingSoon.ts）。
 * 飛び級テストに合格した章は、進み具合のバーの代わりに「飛び級で合格」と出し、レッスンの数を「クリア」で数える
 * （飛び級ではレッスンは完了の扱いにしないので、バーが 0 のままだと何も進んでいないように見えるため）。
 */

import { useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { BookIcon, CheckIcon, ChevronIcon } from '@/components/icons/AppIcons'
import { ComingSoonRows } from '@/components/lesson/ComingSoonCourses'
import { ProgressBar, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, spacing } from '@/constants/Theme'
import type { CourseData } from '@/lib/api/lesson'
import { chapterProgressText } from '@/lib/lesson/chapterDone'

const { palette } = Colors

interface CourseBannerProps {
  course: CourseData
  courses: CourseData[]
  onSelect: (courseId: string) => void
}

export function CourseBanner({ course, courses, onSelect }: CourseBannerProps) {
  const [pickerVisible, setPickerVisible] = useState(false)
  const canSwitch = courses.length > 1
  const { completedLessons, totalLessons } = course.progress

  return (
    <>
      <Pressable
        onPress={canSwitch ? () => setPickerVisible(true) : undefined}
        disabled={!canSwitch}
        accessibilityRole={canSwitch ? 'button' : undefined}
        accessibilityLabel={`${course.title}${course.skipUnlocked ? ' 飛び級で合格' : ''} ${chapterProgressText(course)}${canSwitch ? '、コースを切り替える' : ''}`}
        style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
      >
        <CourseIcon />
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>
            {course.title}
          </Text>
          <ProgressRow course={course} />
        </View>
        {canSwitch && <ChevronIcon direction="down" size={18} color={palette.inkMute} />}
      </Pressable>
      <CoursePicker
        visible={pickerVisible}
        courses={courses}
        selectedId={course.id}
        onClose={() => setPickerVisible(false)}
        onSelect={(id) => {
          setPickerVisible(false)
          onSelect(id)
        }}
      />
    </>
  )
}

function CourseIcon() {
  return (
    <View style={styles.icon}>
      <BookIcon color={palette.white} size={24} />
    </View>
  )
}

/** 進み具合（飛び級で合格した章は、バーの代わりに「飛び級で合格」） */
function ProgressRow({ course }: { course: CourseData }) {
  return (
    <View style={styles.progressRow}>
      {course.skipUnlocked ? (
        <View style={styles.skipBadge}>
          <View style={styles.skipMark}>
            <Text style={styles.skipMarkText}>飛</Text>
          </View>
          <Text style={styles.skipBadgeText}>飛び級で合格</Text>
        </View>
      ) : (
        <ProgressBar
          progress={course.progress.progressPercent / 100}
          height={8}
          style={styles.progressBar}
        />
      )}
      <Text style={[styles.progressText, course.skipUnlocked && styles.progressTextSkip]}>
        {chapterProgressText(course)}
      </Text>
    </View>
  )
}

interface CoursePickerProps {
  visible: boolean
  courses: CourseData[]
  selectedId: string
  onClose: () => void
  onSelect: (courseId: string) => void
}

function CoursePicker({ visible, courses, selectedId, onClose, onSelect }: CoursePickerProps) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="閉じる" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 26 }]}>
        <Text style={styles.sheetTitle}>コースをえらぶ</Text>
        <ScrollView contentContainerStyle={styles.sheetList}>
          {courses.map((c) => {
            const selected = c.id === selectedId
            return (
              <Pressable
                key={c.id}
                onPress={() => onSelect(c.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.row,
                  selected && styles.rowSelected,
                  pressed && styles.pressed,
                ]}
              >
                <CourseIcon />
                <View style={styles.body}>
                  <Text style={styles.title} numberOfLines={1}>
                    {c.title}
                  </Text>
                  {c.sections.length > 0 ? (
                    <ProgressRow course={c} />
                  ) : (
                    <Text style={styles.progressText}>準備中</Text>
                  )}
                </View>
                {selected && (
                  <View style={styles.selectedMark}>
                    <CheckIcon size={14} strokeWidth={3.5} />
                  </View>
                )}
              </Pressable>
            )
          })}
          <ComingSoonRows />
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: spacing.screen,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    backgroundColor: palette.white,
    borderRadius: radius.tile,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: {
    opacity: 0.85,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.small,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  progressBar: {
    flex: 1,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkSub,
  },
  skipBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingLeft: 2,
    paddingRight: 8,
    borderRadius: radius.pill,
    backgroundColor: palette.orangeTint,
  },
  skipMark: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipMarkText: { fontSize: 9, fontWeight: '900', color: palette.white, lineHeight: 12 },
  skipBadgeText: { fontSize: 12, fontWeight: '900', color: palette.orangeText },
  progressTextSkip: { flex: 1, textAlign: 'right' },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.scrim,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '70%',
    backgroundColor: palette.cream,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: 20,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '900',
    paddingHorizontal: spacing.header,
    marginBottom: 12,
  },
  sheetList: {
    paddingHorizontal: spacing.screen,
    gap: 10,
  },
  row: {
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    backgroundColor: palette.white,
    borderRadius: radius.tile,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowSelected: {
    borderColor: palette.orange,
    borderWidth: 2,
  },
  selectedMark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
