import React, { useEffect, useState } from 'react'
import { StyleSheet, Switch, Text, View } from 'react-native'
import { askReminderPermission } from '@/src/notifications/withdrawReminder'
import {
  isWeeklyReminderOn,
  turnOffWeeklyReminder,
  turnOnWeeklyReminder,
  WEEKLY_REMINDER_LABEL,
} from '@/src/notifications/weeklyReminder'
import { fonts, radius, useTheme } from '@/src/theme'

/** Jar detail row for the opt-in weekly savings reminder. Render it only for the owner's own jar. */
export function WeeklyReminderToggle({ jarId, jarName }: { jarId: string; jarName: string }) {
  const theme = useTheme()
  // `null` until we know whether one is scheduled.
  const [isOn, setIsOn] = useState<boolean | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isDenied, setIsDenied] = useState(false)

  useEffect(() => {
    let isMounted = true
    isWeeklyReminderOn(jarId)
      .then((value) => isMounted && setIsOn(value))
      .catch(() => isMounted && setIsOn(false))
    return () => {
      isMounted = false
    }
  }, [jarId])

  async function toggle(next: boolean) {
    setIsBusy(true)
    try {
      if (!next) {
        await turnOffWeeklyReminder(jarId)
        setIsOn(false)
        return
      }
      const permission = await askReminderPermission()
      const isScheduled = permission === 'granted' && (await turnOnWeeklyReminder({ id: jarId, name: jarName }))
      setIsDenied(!isScheduled)
      setIsOn(isScheduled)
    } catch {
      // A reminder is a nice-to-have; leave the switch where the system says it is.
      setIsOn(await isWeeklyReminderOn(jarId).catch(() => false))
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <View style={[styles.row, { backgroundColor: theme.surface2 }]}>
      <View style={styles.text}>
        <Text style={[styles.title, { color: theme.ink }]}>Weekly reminder</Text>
        <Text style={[styles.body, { color: theme.ink2 }]}>
          {isDenied
            ? 'Notifications are off for Slow Money. Turn them on in Android settings to get it.'
            : `A nudge to add to this jar, ${WEEKLY_REMINDER_LABEL}.`}
        </Text>
      </View>
      <Switch
        accessibilityLabel="Weekly reminder"
        disabled={isOn === null || isBusy}
        onValueChange={(next) => void toggle(next)}
        value={isOn === true}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  body: {
    fontFamily: fonts.ui,
    fontSize: 13,
    lineHeight: 18,
  },
  row: {
    alignItems: 'center',
    borderRadius: radius.field,
    flexDirection: 'row',
    gap: 12,
    padding: 16,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
})
