import React, { type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Icon } from '@/src/components/ui/Icon'
import { fonts, useTheme } from '@/src/theme'

interface ScreenHeaderProps {
  onBack: () => void
  /** Text such as `Step 1 of 2`, or an element such as a pill. */
  right?: ReactNode
  title: string
}

export function ScreenHeader({ onBack, right, title }: ScreenHeaderProps) {
  const theme = useTheme()
  return (
    <View style={styles.header}>
      <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={onBack} style={styles.back}>
        <Icon color={theme.ink2} name="back" size={22} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: theme.ink }]}>
        {title}
      </Text>
      {typeof right === 'string' ? <Text style={[styles.hint, { color: theme.muted }]}>{right}</Text> : right}
    </View>
  )
}

const styles = StyleSheet.create({
  back: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    marginLeft: -12,
    width: 44,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    minHeight: 44,
  },
  hint: {
    fontFamily: fonts.ui,
    fontSize: 13,
  },
  title: {
    flex: 1,
    fontFamily: fonts.uiSemiBold,
    fontSize: 16,
  },
})
