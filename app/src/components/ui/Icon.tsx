import React from 'react'
import Svg, { Circle, Path, Rect } from 'react-native-svg'

export type IconName =
  'back' | 'bell' | 'check' | 'clock' | 'copy' | 'external' | 'info' | 'lock' | 'plus' | 'shield' | 'wallet'

const SHAPES: Record<IconName, React.ReactNode> = {
  back: <Path d="M15 6l-6 6 6 6" />,
  bell: (
    <>
      <Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <Path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  copy: (
    <>
      <Rect height={11} rx={2} width={11} x={9} y={9} />
      <Path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </>
  ),
  external: <Path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" />,
  info: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 11v5M12 8h.01" />
    </>
  ),
  lock: (
    <>
      <Rect height={10} rx={2} width={14} x={5} y={11} />
      <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  plus: <Path d="M12 5v14M5 12h14" />,
  shield: <Path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />,
  wallet: (
    <>
      <Rect height={13} rx={2} width={18} x={3} y={6} />
      <Path d="M16 12.5h2M3 9h15V6" />
    </>
  ),
}

/** Line icons from the v4 screens (24px grid, 1.6 stroke). Decorative: label the pressable around them. */
export function Icon({ color, name, size }: { color: string; name: IconName; size: number }) {
  return (
    <Svg
      fill="none"
      height={size}
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
      width={size}
    >
      {SHAPES[name]}
    </Svg>
  )
}
