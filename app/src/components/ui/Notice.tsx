import React, { type PropsWithChildren } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { fonts, radius, useTheme } from '@/src/theme'

/** Raised message block for errors and status, announced by screen readers. */
export function Notice({ body, children, title }: PropsWithChildren<{ body: string; title: string }>) {
  const theme = useTheme()
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: theme.surface2 }]}>
      <Text style={[styles.title, { color: theme.ink }]}>{title}</Text>
      <Text style={[styles.body, { color: theme.ink2 }]}>{body}</Text>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  body: {
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 20,
  },
  notice: {
    borderRadius: radius.field,
    gap: 4,
    padding: 16,
  },
  title: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
})
