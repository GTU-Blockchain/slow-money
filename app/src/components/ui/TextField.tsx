import React from 'react'
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native'
import { fonts, radius, useTheme } from '@/src/theme'

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  error?: string | null
  helper?: string
  label: string
}

export function TextField({ error, helper, label, ...input }: TextFieldProps) {
  const theme = useTheme()
  const note = error ?? helper
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.muted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.muted}
        selectionColor={theme.progress}
        {...input}
        style={[
          styles.input,
          { backgroundColor: theme.surface, borderColor: error ? theme.waiting : theme.line2, color: theme.ink },
        ]}
      />
      {note ? <Text style={[styles.note, { color: error ? theme.waiting : theme.muted }]}>{note}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  input: {
    borderRadius: radius.field,
    borderWidth: 1,
    fontFamily: fonts.ui,
    fontSize: 17,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  note: {
    fontFamily: fonts.ui,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
})
