/**
 * 座学: 盤の図がない説明の見せ方（3つ）
 *
 * - CharacterLayout（案A「駒猫が主役」）: 薄いオレンジの丸に大きな駒猫、その下に上向きのしっぽの吹き出し
 * - PointsLayout（案B「ポイントカード」）: 大事な一文と要点 2〜3 のカード、その下に駒猫の一言
 * - ChartLayout（案C「図解つき」）: 横棒のくらべ図のカード、その下に駒猫の説明
 *
 * 色は constants/Colors.ts のオレンジ系だけ（緑は正解、赤はハートと間違いの枠だけに使う決まり）。
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

import {
  DEFAULT_CHART_NOTE,
  type SlideChart,
  type SlidePointIcon,
  type SlidePoints,
} from '@komaneko/shared'
import { Image, StyleSheet, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'

import { SpeechBubble, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing } from '@/constants/Theme'

const { palette } = Colors
const characterImage = require('@/assets/images/character/sitting.png')

/** 案A の丸と駒猫の大きさ */
const HERO_CIRCLE = 168
const HERO_CHARACTER = 136
/** カードの下の駒猫 */
const SMALL_CHARACTER = 64
const CARD_STEP = 4

// =============================================================================
// 案A: 駒猫が主役
// =============================================================================

export function CharacterLayout({ body }: { body: string }) {
  return (
    <View style={styles.heroWrap}>
      <View style={styles.heroCircle}>
        <Image source={characterImage} style={styles.heroCharacter} resizeMode="contain" />
      </View>
      {/* 上向きのしっぽ（枠の色の三角の上に、白の三角を重ねる） */}
      <View style={styles.tail}>
        <View style={styles.tailOuter} />
        <View style={styles.tailInner} />
      </View>
      <View style={styles.heroBubbleOuter}>
        <View style={styles.heroBubble}>
          <Text style={styles.heroText}>{body}</Text>
        </View>
      </View>
    </View>
  )
}

// =============================================================================
// 案B: ポイントカード
// =============================================================================

export function PointsLayout({ points, body }: { points: SlidePoints; body: string }) {
  return (
    <View style={styles.cardWrap}>
      <Card>
        <View style={styles.pointLabel}>
          <Text style={styles.pointLabelText}>ポイント</Text>
        </View>
        <Text style={styles.headline} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
          {points.headline}
        </Text>
        <View style={styles.divider} />
        {points.items.map((item) => (
          <View key={item.title} style={styles.pointRow}>
            <View style={styles.pointIcon}>
              <PointIcon icon={item.icon ?? 'check'} />
            </View>
            <View style={styles.pointBody}>
              <Text style={styles.pointTitle}>{item.title}</Text>
              <Text style={styles.pointText}>{item.text}</Text>
            </View>
          </View>
        ))}
      </Card>
      <CatSays body={body} />
    </View>
  )
}

/** 要点の丸アイコン（線の絵。色は orangeInk） */
function PointIcon({ icon }: { icon: SlidePointIcon }) {
  const stroke = palette.orangeInk
  const common = {
    fill: 'none',
    stroke,
    strokeWidth: 2.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      {icon === 'bolt' && <Path d="M13 4l-6 9h5l-1 7 6-9h-5z" {...common} />}
      {icon === 'shield' && <Path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" {...common} />}
      {icon === 'check' && <Path d="M5 12.5l4.5 4.5L19 7.5" {...common} />}
      {icon === 'clock' && (
        <>
          <Circle cx={12} cy={12} r={8} {...common} />
          <Path d="M12 7.5V12l3 2" {...common} />
        </>
      )}
      {icon === 'star' && (
        <Path
          d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"
          {...common}
        />
      )}
    </Svg>
  )
}

// =============================================================================
// 案C: 図解つき
// =============================================================================

export function ChartLayout({ chart, body }: { chart: SlideChart; body: string }) {
  const max = Math.max(...chart.bars.map((b) => b.value), 1)
  return (
    <View style={styles.cardWrap}>
      <Card>
        <View style={styles.chartHeader}>
          <Text style={styles.chartTitle}>{chart.title}</Text>
          <Text style={styles.chartNote}>{chart.note ?? DEFAULT_CHART_NOTE}</Text>
        </View>
        {chart.bars.map((bar) => (
          <View
            key={bar.label}
            style={styles.barRow}
            accessible
            accessibilityLabel={`${bar.label}: ${describeValue(bar.value, chart)}`}
          >
            <Text style={styles.barLabel} numberOfLines={1}>
              {bar.label}
            </Text>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${Math.max(4, bar.value)}%`,
                    // 長い棒ほど濃いオレンジ（棒の色はオレンジ系だけ）
                    backgroundColor: bar.value >= max * 0.6 ? palette.orangeInk : palette.orange,
                  },
                ]}
              />
            </View>
          </View>
        ))}
        <View style={styles.scale}>
          <Text style={styles.scaleText}>{chart.minLabel}</Text>
          <Text style={styles.scaleText}>{chart.maxLabel}</Text>
        </View>
      </Card>
      <CatSays body={body} />
    </View>
  )
}

/** 読み上げ用: 棒の長さを目盛りの言葉で言う */
function describeValue(value: number, chart: SlideChart): string {
  if (value < 40) return chart.minLabel
  if (value > 60) return chart.maxLabel
  return `${chart.minLabel}と${chart.maxLabel}のあいだ`
}

// =============================================================================
// 共通
// =============================================================================

/** 白いカード（下に段がつく） */
function Card({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.cardOuter}>
      <View style={styles.card}>{children}</View>
    </View>
  )
}

/** カードの下の、小さな駒猫と吹き出し */
function CatSays({ body }: { body: string }) {
  return (
    <View style={styles.catRow}>
      <Image source={characterImage} style={styles.smallCharacter} resizeMode="contain" />
      <SpeechBubble style={styles.catBubble} textStyle={styles.catText}>
        {body}
      </SpeechBubble>
    </View>
  )
}

const TAIL = 12

const styles = StyleSheet.create({
  // 案A
  heroWrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.lg,
  },
  heroCircle: {
    width: HERO_CIRCLE,
    height: HERO_CIRCLE,
    borderRadius: HERO_CIRCLE / 2,
    backgroundColor: palette.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCharacter: {
    width: HERO_CHARACTER,
    height: HERO_CHARACTER,
  },
  tail: {
    marginTop: spacing.md,
    width: TAIL * 2,
    height: TAIL + 2,
    alignItems: 'center',
    marginBottom: -2,
    zIndex: 1,
  },
  tailOuter: {
    position: 'absolute',
    top: 0,
    width: 0,
    height: 0,
    borderLeftWidth: TAIL,
    borderRightWidth: TAIL,
    borderBottomWidth: TAIL + 2,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: palette.line,
  },
  tailInner: {
    position: 'absolute',
    top: 3,
    width: 0,
    height: 0,
    borderLeftWidth: TAIL - 3,
    borderRightWidth: TAIL - 3,
    borderBottomWidth: TAIL,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: palette.white,
  },
  heroBubbleOuter: {
    alignSelf: 'stretch',
    borderRadius: radius.card,
    backgroundColor: palette.cardStep,
    paddingBottom: CARD_STEP,
  },
  heroBubble: {
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: palette.line,
    backgroundColor: palette.white,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl + 2,
  },
  heroText: {
    fontSize: 17,
    fontWeight: '500',
    lineHeight: 30,
    color: palette.ink,
  },

  // 案B・C の共通
  cardWrap: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    gap: spacing.md + 2,
  },
  cardOuter: {
    borderRadius: radius.card,
    backgroundColor: palette.cardStep,
    paddingBottom: CARD_STEP,
  },
  card: {
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: palette.line,
    backgroundColor: palette.white,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl,
    gap: spacing.lg,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  smallCharacter: {
    width: SMALL_CHARACTER,
    height: SMALL_CHARACTER,
  },
  catBubble: {
    flex: 1,
  },
  catText: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 25,
    color: palette.ink,
  },

  // 案B
  pointLabel: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    backgroundColor: palette.orangeSoft,
    paddingVertical: 4,
    paddingHorizontal: spacing.md,
  },
  pointLabelText: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.orangeText,
  },
  headline: {
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 32,
    color: palette.ink,
  },
  divider: {
    height: 2,
    backgroundColor: palette.track,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  pointIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: palette.orangeTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  pointBody: {
    flex: 1,
  },
  pointTitle: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 24,
    color: palette.ink,
  },
  pointText: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 24,
    color: palette.ink,
  },

  // 案C
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  chartTitle: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink,
  },
  chartNote: {
    fontSize: 12,
    fontWeight: '500',
    color: palette.inkSub,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  barLabel: {
    width: 72,
    fontSize: 14,
    fontWeight: '700',
    color: palette.ink,
  },
  barTrack: {
    flex: 1,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: palette.track,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  scale: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingLeft: 72 + spacing.sm + 2,
    marginTop: -spacing.sm,
  },
  scaleText: {
    fontSize: 12,
    fontWeight: '500',
    color: palette.inkSub,
  },
})
