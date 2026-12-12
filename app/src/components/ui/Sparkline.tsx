import React, { useState } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { useTheme } from '@/src/theme'

const MAX_POINTS = 60
const INSET = 6

/** Thins a long series evenly and always keeps the latest value. */
function thin(values: readonly number[]): number[] {
  if (values.length <= MAX_POINTS) return [...values]
  const step = (values.length - 1) / (MAX_POINTS - 1)
  return Array.from({ length: MAX_POINTS }, (_, i) => values[Math.round(i * step)])
}

export function Sparkline({ height = 72, values }: { height?: number; values: readonly number[] }) {
  const theme = useTheme()
  const [width, setWidth] = useState(310)
  const points = thin(values)
  const min = Math.min(...points)
  const range = Math.max(...points) - min
  const x = (i: number) => (i / (points.length - 1)) * (width - INSET)
  const y = (value: number) => (range === 0 ? height / 2 : INSET + (1 - (value - min) / range) * (height - INSET * 2))
  const line = points.map((value, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join(' ')
  const last = points.length - 1

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height }}>
      {points.length > 1 ? (
        <Svg height={height} width={width}>
          <Path d={`${line} L${x(last)} ${height} L0 ${height} Z`} fill={theme.ink2} opacity={0.06} />
          <Path d={line} fill="none" stroke={theme.ink2} strokeLinejoin="round" strokeWidth={1.6} />
          <Circle cx={x(last)} cy={y(points[last])} fill={theme.progress} r={3.5} />
        </Svg>
      ) : null}
    </View>
  )
}
