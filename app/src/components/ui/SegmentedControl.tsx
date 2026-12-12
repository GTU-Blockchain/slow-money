import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { fonts, radius, useTheme } from '@/src/theme'

interface SegmentedControlProps {
  compact?: boolean
  onChange: (value: number) => void
  options: readonly { label: string; value: number }[]
  value: number
}

export function SegmentedControl({ compact = false, onChange, options, value }: SegmentedControlProps) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole="radiogroup"
      style={[styles.track, { backgroundColor: theme.surface, borderColor: theme.line }]}
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              compact && styles.segmentCompact,
              selected && { backgroundColor: theme.surface2, borderColor: theme.ink },
            ]}
          >
            <Text style={[styles.label, compact && styles.labelCompact, { color: selected ? theme.ink : theme.ink2 }]}>
              {option.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
  labelCompact: {
    fontSize: 14,
  },
  segment: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: 11,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 48,
  },
  segmentCompact: {
    minHeight: 40,
  },
  track: {
    borderRadius: radius.field,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
})
