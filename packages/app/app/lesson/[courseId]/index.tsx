/**
 * 旧コース詳細の URL（/lesson/:courseId）
 *
 * コース詳細は駒塾タブのすごろくの道にまとめたので、そのコースを選んだ駒塾タブへ移す。
 */

import { Redirect, useLocalSearchParams } from 'expo-router'

export default function CourseRedirect() {
  const { courseId } = useLocalSearchParams<{ courseId: string }>()
  return <Redirect href={{ pathname: '/lesson', params: courseId ? { courseId } : {} }} />
}
