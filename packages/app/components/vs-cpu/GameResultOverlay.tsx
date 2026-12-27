/**
 * 駒猫と対局: 終局の演出
 *
 * 勝ち: 光の帯がまわり、紙吹雪がはじけて降る。駒猫がぴょんぴょん跳ねて喜ぶ
 * 負け: 駒猫がゆっくり体をゆらして励ます。小さな星がふわふわ上る
 * 引き分け: 駒猫が首をかしげる
 * どれも見出しが1文字ずつ弾んで出て、そのあと波のようにゆれつづける。
 * 下のカードの「もう一回」「強さを変える」はすぐ押せる。
 *
 * 動きは react-native-reanimated（UIスレッド）。
 * 端末の「視差効果を減らす」がオンなら、reanimated が動きを最後の形に飛ばす。
 */

import { useEffect, useMemo } from 'react'
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  type SharedValue,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'

import { PrimaryButton, SecondaryButton, SpeechBubble, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius, spacing, typography } from '@/constants/Theme'
import {
  type ConfettiPiece,
  type ResultKind,
  confettiOffset,
  createConfetti,
} from '@/lib/gameResult/presentation'

const { palette } = Colors
const characterSitting = require('@/assets/images/character/sitting.png')

const CONFETTI_COLORS = [
  palette.orange,
  palette.orangeMid,
  palette.board,
  palette.green,
  palette.orangeDeep,
  palette.greenLine,
]

/** 見出しの文字が出はじめる時刻（ミリ秒） */
const TITLE_START = 250
/** 1文字ごとの遅れ */
const LETTER_STAGGER = 70
/** 下のカードが出る時刻 */
const PANEL_START = 650

interface GameResultOverlayProps {
  kind: ResultKind
  title: string
  subtitle: string
  /** 駒猫のセリフ */
  message: string
  /** 「詰み ・ 63手 ・ ふつう」など */
  detail: string
  onRetry: () => void
  onChangeLevel: () => void
  /** 演出を閉じて盤面を見る */
  onDismiss: () => void
}

export function GameResultOverlay({
  kind,
  title,
  subtitle,
  message,
  detail,
  onRetry,
  onChangeLevel,
  onDismiss,
}: GameResultOverlayProps) {
  const insets = useSafeAreaInsets()
  const isWin = kind === 'win'

  return (
    <Animated.View entering={FadeIn.duration(220)} style={styles.overlay} accessibilityViewIsModal>
      <View style={styles.stage}>
        <View style={styles.hero}>
          {isWin && <SunRays />}
          {kind === 'lose' && <FloatingStars />}
          <Character kind={kind} />
        </View>

        <BouncyTitle text={title} kind={kind} />
        <Animated.View entering={FadeIn.delay(TITLE_START + title.length * LETTER_STAGGER)}>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </Animated.View>
        {isWin && <Twinkles />}
      </View>

      <ResultPanel
        bottomInset={insets.bottom}
        message={message}
        detail={detail}
        kind={kind}
        onRetry={onRetry}
        onChangeLevel={onChangeLevel}
        onDismiss={onDismiss}
      />

      {isWin && <Confetti />}
    </Animated.View>
  )
}

// ---------------------------------------------------------------------------
// 見出し: 1文字ずつ上から落ちてきて弾み、そのあと波のようにゆれる
// ---------------------------------------------------------------------------

function BouncyTitle({ text, kind }: { text: string; kind: ResultKind }) {
  const letters = Array.from(text)
  const fontSize = letters.length > 6 ? 40 : 46
  return (
    <View style={styles.titleRow} accessible accessibilityRole="header" accessibilityLabel={text}>
      {letters.map((ch, i) => (
        <BouncyLetter
          // biome-ignore lint/suspicious/noArrayIndexKey: 文字の並びは変わらない
          key={i}
          char={ch}
          index={i}
          kind={kind}
          fontSize={fontSize}
        />
      ))}
    </View>
  )
}

function BouncyLetter({
  char,
  index,
  kind,
  fontSize,
}: {
  char: string
  index: number
  kind: ResultKind
  fontSize: number
}) {
  const enter = useSharedValue(0)
  const wave = useSharedValue(0)

  useEffect(() => {
    const delay = TITLE_START + index * LETTER_STAGGER
    enter.value = withDelay(delay, withSpring(1, { damping: 7, stiffness: 180, mass: 0.7 }))
    // 負けはゆれを小さく・ゆっくり（はしゃぎすぎない）
    const amp = kind === 'win' ? 1 : 0.4
    const period = kind === 'win' ? 420 : 900
    wave.value = withDelay(
      delay + 700 + index * 60,
      withRepeat(
        withSequence(
          withTiming(amp, { duration: period, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: period, easing: Easing.in(Easing.quad) }),
          // 一巡したら少し休む
          withTiming(0, { duration: kind === 'win' ? 500 : 1200 }),
        ),
        -1,
      ),
    )
  }, [enter, wave, index, kind])

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(enter.value, [0, 0.2], [0, 1], 'clamp'),
    transform: [
      { translateY: interpolate(enter.value, [0, 1], [-70, 0]) - wave.value * 10 },
      { scale: interpolate(enter.value, [0, 1], [0.3, 1]) + wave.value * 0.06 },
      { rotate: `${interpolate(enter.value, [0, 1], [index % 2 === 0 ? -25 : 25, 0])}deg` },
    ],
  }))

  const color = kind === 'win' ? palette.orange : palette.ink
  const shadow = kind === 'win' ? palette.orangeDeep : palette.cardStep
  return (
    <Animated.View style={style}>
      <Text
        style={[
          styles.titleLetter,
          {
            fontSize,
            lineHeight: fontSize * 1.25,
            color,
            // ぼかしなしの下影（デザインの決まり）
            textShadowColor: shadow,
            textShadowOffset: { width: 0, height: 4 },
            textShadowRadius: 0,
          },
        ]}
      >
        {char}
      </Text>
    </Animated.View>
  )
}

// ---------------------------------------------------------------------------
// 駒猫
// ---------------------------------------------------------------------------

function Character({ kind }: { kind: ResultKind }) {
  const appear = useSharedValue(0)
  const loop = useSharedValue(0)

  useEffect(() => {
    appear.value = withSpring(1, { damping: 9, stiffness: 140 })
    if (kind === 'win') {
      // ぴょん → 着地でつぶれる → 少し休む、をくり返す
      loop.value = withDelay(
        500,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 240, easing: Easing.in(Easing.quad) }),
            withTiming(-1, { duration: 90 }),
            withTiming(0, { duration: 120 }),
            withTiming(0, { duration: 350 }),
          ),
          -1,
        ),
      )
    } else {
      // 左右にゆっくりゆれる（負け: よしよし、引き分け: 首かしげ）
      const duration = kind === 'lose' ? 1100 : 800
      loop.value = withDelay(
        400,
        withRepeat(
          withSequence(
            withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }),
            withTiming(-1, { duration: duration * 2, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
        ),
      )
    }
  }, [appear, loop, kind])

  const style = useAnimatedStyle(() => {
    const base = {
      opacity: interpolate(appear.value, [0, 0.3], [0, 1], 'clamp'),
    }
    if (kind === 'win') {
      const up = Math.max(loop.value, 0)
      const squash = Math.min(loop.value, 0) // -1 で着地のつぶれ
      return {
        ...base,
        transform: [
          { translateY: interpolate(appear.value, [0, 1], [60, 0]) - up * 34 },
          { scaleX: interpolate(appear.value, [0, 1], [0.5, 1]) - squash * 0.08 },
          { scaleY: interpolate(appear.value, [0, 1], [0.5, 1]) + squash * 0.1 + up * 0.04 },
        ],
      }
    }
    const tilt = kind === 'lose' ? 5 : 9
    return {
      ...base,
      transform: [
        { translateY: interpolate(appear.value, [0, 1], [60, 0]) },
        { scale: interpolate(appear.value, [0, 1], [0.5, 1]) },
        { rotate: `${loop.value * tilt}deg` },
        { translateX: loop.value * (kind === 'lose' ? 4 : 0) },
      ],
    }
  })

  return (
    <Animated.View style={[styles.character, style]}>
      <Image
        source={characterSitting}
        style={styles.characterImage}
        resizeMode="contain"
        accessibilityLabel="駒猫"
      />
      {kind === 'lose' && <SweatDrop />}
    </Animated.View>
  )
}

/** 負けたときの駒猫の顔の横の汗（「あちゃ〜」の気持ち） */
function SweatDrop() {
  const drip = useSharedValue(0)
  useEffect(() => {
    drip.value = withDelay(
      700,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 900, easing: Easing.in(Easing.quad) }),
          withTiming(1, { duration: 900 }),
          withTiming(0, { duration: 0 }),
        ),
        -1,
      ),
    )
  }, [drip])
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(drip.value, [0, 0.15, 0.8, 1], [0, 1, 1, 0]),
    transform: [{ translateY: drip.value * 10 }],
  }))
  return (
    <Animated.View style={[styles.sweat, style]} pointerEvents="none">
      <Svg width={14} height={20} viewBox="0 0 14 20">
        <Path
          d="M7 0 C9 6 14 10 14 13.5 A7 7 0 0 1 0 13.5 C0 10 5 6 7 0 Z"
          fill={palette.white}
          stroke={palette.inkFaint}
          strokeWidth={1.5}
        />
      </Svg>
    </Animated.View>
  )
}

// ---------------------------------------------------------------------------
// 勝ちの光: 駒猫の後ろでゆっくりまわる光の帯と、ふくらむ光の輪
// ---------------------------------------------------------------------------

const RAY_SIZE = 340

function raysPath(count: number, r: number): string {
  const c = r
  let d = ''
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * Math.PI * 2
    const a1 = a0 + (Math.PI * 2) / count / 2
    d += `M${c} ${c} L${c + r * Math.cos(a0)} ${c + r * Math.sin(a0)} L${c + r * Math.cos(a1)} ${c + r * Math.sin(a1)} Z `
  }
  return d
}

function SunRays() {
  const rotation = useSharedValue(0)
  const appear = useSharedValue(0)
  const pulse = useSharedValue(0)
  const path = useMemo(() => raysPath(14, RAY_SIZE / 2), [])

  useEffect(() => {
    appear.value = withTiming(1, { duration: 500, easing: Easing.out(Easing.back(1.6)) })
    rotation.value = withRepeat(withTiming(360, { duration: 16000, easing: Easing.linear }), -1)
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 900, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    )
  }, [rotation, appear, pulse])

  const raysStyle = useAnimatedStyle(() => ({
    opacity: appear.value * 0.9,
    transform: [{ rotate: `${rotation.value}deg` }, { scale: appear.value }],
  }))
  const glowStyle = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [{ scale: appear.value * (1 + pulse.value * 0.08) }],
  }))

  return (
    <View style={styles.raysWrap} pointerEvents="none">
      <Animated.View style={[styles.rays, raysStyle]}>
        <Svg width={RAY_SIZE} height={RAY_SIZE}>
          <Path d={path} fill={palette.orangeMid} opacity={0.35} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.glow, glowStyle]} />
    </View>
  )
}

/** 見出しのまわりでまたたく星 */
const TWINKLE_SPOTS = [
  { left: '8%', top: '18%', size: 22, delay: 600 },
  { left: '84%', top: '12%', size: 18, delay: 900 },
  { left: '14%', top: '62%', size: 16, delay: 1200 },
  { left: '80%', top: '58%', size: 24, delay: 750 },
  { left: '50%', top: '4%', size: 14, delay: 1400 },
] as const

function Twinkles() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {TWINKLE_SPOTS.map((s) => (
        <Twinkle key={`${s.left}-${s.top}`} {...s} />
      ))}
    </View>
  )
}

function Twinkle({
  left,
  top,
  size,
  delay,
}: {
  left: `${number}%`
  top: `${number}%`
  size: number
  delay: number
}) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 380, easing: Easing.out(Easing.back(2)) }),
          withTiming(0, { duration: 380 }),
          withTiming(0, { duration: 700 }),
        ),
        -1,
      ),
    )
  }, [t, delay])
  const style = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ scale: t.value }, { rotate: `${t.value * 45}deg` }],
  }))
  return (
    <Animated.View style={[{ position: 'absolute', left, top }, style]}>
      <StarShape size={size} color={palette.orangeMid} />
    </Animated.View>
  )
}

function StarShape({ size, color }: { size: number; color: string }) {
  // 4つの角のきらきら
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Path
        d="M10 0 Q11.5 8.5 20 10 Q11.5 11.5 10 20 Q8.5 11.5 0 10 Q8.5 8.5 10 0 Z"
        fill={color}
      />
    </Svg>
  )
}

// ---------------------------------------------------------------------------
// 負けの星: 駒猫のまわりから小さな星がふわふわ上っていく（「だいじょうぶ」の気持ち）
// ---------------------------------------------------------------------------

const FLOAT_STARS = [
  { x: -110, delay: 300, size: 16 },
  { x: 100, delay: 900, size: 20 },
  { x: -70, delay: 1600, size: 14 },
  { x: 120, delay: 2100, size: 15 },
  { x: -125, delay: 2700, size: 18 },
]

function FloatingStars() {
  return (
    <View style={styles.floatWrap} pointerEvents="none">
      {FLOAT_STARS.map((s) => (
        <FloatingStar key={s.delay} {...s} />
      ))}
    </View>
  )
}

function FloatingStar({ x, delay, size }: { x: number; delay: number; size: number }) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 3200, easing: Easing.out(Easing.quad) }), -1),
    )
  }, [t, delay])
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.15, 0.7, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: x + Math.sin(t.value * Math.PI * 2) * 8 },
      { translateY: interpolate(t.value, [0, 1], [40, -110]) },
      { scale: interpolate(t.value, [0, 0.2, 1], [0.4, 1, 0.8]) },
    ],
  }))
  return (
    <Animated.View style={[styles.floatStar, style]}>
      <StarShape size={size} color={palette.orangeMid} />
    </Animated.View>
  )
}

// ---------------------------------------------------------------------------
// 紙吹雪
// ---------------------------------------------------------------------------

function Confetti() {
  const { width, height } = useWindowDimensions()
  const pieces = useMemo(
    () =>
      createConfetti({
        width,
        height,
        burstX: width / 2,
        burstY: height * 0.36,
        colorCount: CONFETTI_COLORS.length,
      }),
    [width, height],
  )
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {pieces.map((p, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 紙吹雪の並びは変わらない
        <ConfettiBit key={i} piece={p} gravityScale={p.y0 < 0 ? 0.35 : 1} />
      ))}
    </View>
  )
}

function ConfettiBit({ piece, gravityScale }: { piece: ConfettiPiece; gravityScale: number }) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(
      piece.delay,
      withTiming(1, { duration: piece.duration * 1000, easing: Easing.linear }),
    )
  }, [t, piece])
  const style = useAnimatedStyle(() => bitStyle(t, piece, gravityScale))
  return (
    <Animated.View
      style={[
        styles.confetti,
        {
          left: piece.x0,
          top: piece.y0,
          width: piece.width,
          height: piece.round ? piece.width : piece.height,
          borderRadius: piece.round ? piece.width / 2 : 2,
          backgroundColor: CONFETTI_COLORS[piece.colorIndex],
        },
        style,
      ]}
    />
  )
}

function bitStyle(t: SharedValue<number>, piece: ConfettiPiece, gravityScale: number) {
  'worklet'
  const s = t.value * piece.duration
  const { x, y } = confettiOffset(piece, s, gravityScale)
  return {
    opacity: t.value === 0 ? 0 : interpolate(t.value, [0, 0.8, 1], [1, 1, 0]),
    transform: [
      { translateX: x },
      { translateY: y },
      { rotate: `${piece.spin * s}deg` },
      // 裏返ってひらひらして見える
      { scaleY: Math.cos(s * piece.flip) },
    ],
  }
}

// ---------------------------------------------------------------------------
// 下のカード: セリフ・結果・次の行動
// ---------------------------------------------------------------------------

function ResultPanel({
  bottomInset,
  message,
  detail,
  kind,
  onRetry,
  onChangeLevel,
  onDismiss,
}: {
  bottomInset: number
  message: string
  detail: string
  kind: ResultKind
  onRetry: () => void
  onChangeLevel: () => void
  onDismiss: () => void
}) {
  const slide = useSharedValue(0)
  useEffect(() => {
    slide.value = withDelay(PANEL_START, withSpring(1, { damping: 14, stiffness: 140 }))
  }, [slide])
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(slide.value, [0, 0.4], [0, 1], 'clamp'),
    transform: [{ translateY: interpolate(slide.value, [0, 1], [120, 0]) }],
  }))

  return (
    <Animated.View style={[styles.panel, { paddingBottom: bottomInset + 16 }, style]}>
      <SpeechBubble style={styles.bubble}>{message}</SpeechBubble>
      <Text style={styles.detail}>{detail}</Text>
      <View style={styles.buttons}>
        <SecondaryButton
          label="強さを変える"
          onPress={onChangeLevel}
          style={styles.button}
          testID="result-change-level"
        />
        <PrimaryButton
          label={kind === 'win' ? 'もう一回！' : 'もう一回'}
          size="small"
          onPress={onRetry}
          style={styles.button}
          testID="result-retry"
        />
      </View>
      <TextButton label="盤面を見る" onPress={onDismiss} style={styles.dismiss} />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.creamVeil,
    zIndex: 200,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.screen,
  },
  hero: {
    width: RAY_SIZE,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  raysWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rays: {
    position: 'absolute',
    width: RAY_SIZE,
    height: RAY_SIZE,
  },
  glow: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: palette.orangeSoft,
    borderWidth: 6,
    borderColor: palette.white,
  },
  character: {
    width: 170,
    height: 200,
  },
  characterImage: {
    width: '100%',
    height: '100%',
  },
  sweat: {
    position: 'absolute',
    right: 30,
    top: 50,
  },
  floatWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatStar: {
    position: 'absolute',
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 8,
  },
  titleLetter: {
    ...typography.display,
    letterSpacing: 1,
  },
  subtitle: {
    ...typography.heading,
    fontSize: 17,
    color: palette.inkSub,
    marginTop: 6,
    textAlign: 'center',
  },
  confetti: {
    position: 'absolute',
  },
  panel: {
    backgroundColor: palette.white,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: borderWidth.card,
    borderColor: palette.line,
    paddingTop: 18,
    paddingHorizontal: spacing.screen,
    gap: 10,
  },
  bubble: {
    alignSelf: 'stretch',
    backgroundColor: palette.cream,
  },
  detail: {
    ...typography.label,
    fontSize: 13,
    color: palette.inkSub,
    textAlign: 'center',
  },
  buttons: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },
  button: {
    flex: 1,
  },
  dismiss: {
    alignSelf: 'center',
  },
})
