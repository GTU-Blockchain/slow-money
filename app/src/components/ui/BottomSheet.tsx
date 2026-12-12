import React, { type PropsWithChildren } from 'react'
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, useTheme } from '@/src/theme'

interface BottomSheetProps {
  onClose: () => void
  visible: boolean
}

export function BottomSheet({ children, onClose, visible }: PropsWithChildren<BottomSheetProps>) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Modal
      animationType="slide"
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg, opacity: 0.65 }]}
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.surface, borderColor: theme.line2, marginTop: insets.top + 44 },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.line2 }]} />
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 16 }]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  fill: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  handle: {
    alignSelf: 'center',
    borderRadius: 2,
    height: 4,
    marginTop: 10,
    width: 40,
  },
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: 1,
    flexShrink: 1,
  },
})
