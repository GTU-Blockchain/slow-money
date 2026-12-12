import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { fonts, useTheme } from '@/src/theme'

interface ProgressRingProps {
  /** Whole percentage, or `null` when the jar has no goal. */
  pct: number | null
  /** Draws the arc in the `waiting` color while a withdrawal is pending. */
  pending?: boolean
  size?: number
  strokeWidth?: number
}

export function ProgressRing({ pct, pending = false, size = 56, strokeWidth = 4 }: ProgressRingProps) {
  const theme = useTheme()
  const center = size / 2
  const r = center - strokeWidth / 2
  const circumference = 2 * Math.PI * r
  const ring = { cx: center, cy: center, fill: 'none', r, strokeWidth }

  return (
    <View style={{ height: size, width: size }}>
      <Svg height={size} viewBox={`0 0 ${size} ${size}`} width={size}>
        <Circle {...ring} stroke={theme.line2} />
        {pct ? (
          <Circle
            {...ring}
            stroke={pending ? theme.waiting : theme.progress}
            strokeDasharray={[(circumference * pct) / 100, circumference]}
            strokeLinecap="round"
            transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
      </Svg>
      <View style={styles.center}>
        <Text
          maxFontSizeMultiplier={1.2}
          style={[styles.label, size >= 100 && styles.labelLarge, { color: theme.ink }]}
        >
          {pct === null ? '–' : `${pct}%`}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  labelLarge: {
    fontSize: 22,
  },
})
