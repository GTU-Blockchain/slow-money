import * as Notifications from 'expo-notifications'
import { type Href, useRouter } from 'expo-router'
import { useEffect } from 'react'

/** Opens the screen a tapped reminder points to, also when the tap is what started the app. */
export function NotificationRouter() {
  const router = useRouter()
  const response = Notifications.useLastNotificationResponse()

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return
    const url = response.notification.request.content.data?.url
    // Only our own reminder links, never an arbitrary route from a notification payload.
    if (typeof url !== 'string' || !/^\/jars\/[1-9A-HJ-NP-Za-km-z]{32,44}(\/withdraw)?$/.test(url)) return
    router.push(url as Href)
    // Otherwise the same tap would open the screen again on the next launch.
    Notifications.clearLastNotificationResponse()
  }, [response, router])

  return null
}
