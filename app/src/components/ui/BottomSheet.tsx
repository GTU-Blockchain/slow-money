import React, { type PropsWithChildren, useEffect, useState } from 'react'
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, useTheme } from '@/src/theme'

interface BottomSheetProps {
  onClose: () => void
  visible: boolean
}

/**
 * A sheet that slides up from the bottom. Put the content in `BottomSheetBody`, which scrolls,
 * and the main action in `BottomSheetFooter`, which stays above the keyboard.
 */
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
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

export function BottomSheetBody({ children }: PropsWithChildren) {
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  )
}

export function BottomSheetFooter({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets()
  const keyboardOpen = useKeyboardOpen()
  // The keyboard already covers the navigation bar, so its inset would only add a gap.
  return <View style={[styles.footer, { paddingBottom: (keyboardOpen ? 0 : insets.bottom) + 16 }]}>{children}</View>
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true))
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return open
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 16,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  fill: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  footer: {
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 4,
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
