import React from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { Icon, type IconName } from '@/src/components/ui/Icon'
import { fonts, radius, useTheme } from '@/src/theme'

interface ButtonProps {
  disabled?: boolean
  icon?: IconName
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary'
}

export function Button({ disabled = false, icon, label, onPress, variant = 'primary' }: ButtonProps) {
  const theme = useTheme()
  const isPrimary = variant === 'primary'
  const color = isPrimary ? theme.onInk : theme.ink

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isPrimary ? { backgroundColor: theme.ink } : { borderColor: theme.line2, borderWidth: 1 },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {icon ? <Icon color={color} name={icon} size={18} /> : null}
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: radius.field,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 16,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 16,
  },
  pressed: {
    opacity: 0.8,
  },
})
