/**
 * 駒塾で最後に選んだコースを覚えておく
 *
 * 駒塾タブの道と、ホームの「つづきから」で同じコースを出すために使う。
 */

import AsyncStorage from '@react-native-async-storage/async-storage'

const SELECTED_COURSE_KEY = 'juku.selectedCourseId'

export async function readSelectedCourseId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(SELECTED_COURSE_KEY)
  } catch {
    return null
  }
}

export function storeSelectedCourseId(courseId: string): void {
  AsyncStorage.setItem(SELECTED_COURSE_KEY, courseId).catch(() => {
    // 保存できなくても、つぎに開いたとき別のコースが出るだけ
  })
}
