import React, { type PropsWithChildren } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Line } from 'react-native-svg'

interface LockDialProps {
  /** Tick color, or a function of the tick index (clockwise from 12 o'clock). */
  color: string | ((index: number) => string)
  count: number
  rInner: number
  rOuter: number
  size: number
  strokeWidth?: number
}

/** Radial-tick dial, sizes per design/DESIGN.md section 5. Children are centered inside it. */
export function LockDial({
  children,
  color,
  count,
  rInner,
  rOuter,
  size,
  strokeWidth = 2.5,
}: PropsWithChildren<LockDialProps>) {
  const center = size / 2
  return (
    <View style={{ height: size, width: size }}>
      <Svg height={size} viewBox={`0 0 ${size} ${size}`} width={size}>
        {Array.from({ length: count }, (_, i) => {
          const angle = (i / count) * 2 * Math.PI - Math.PI / 2
          return (
            <Line
              key={i}
              stroke={typeof color === 'function' ? color(i) : color}
              strokeLinecap="round"
              strokeWidth={strokeWidth}
              x1={center + rInner * Math.cos(angle)}
              x2={center + rOuter * Math.cos(angle)}
              y1={center + rInner * Math.sin(angle)}
              y2={center + rOuter * Math.sin(angle)}
            />
          )
        })}
      </Svg>
      <View style={styles.center}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
