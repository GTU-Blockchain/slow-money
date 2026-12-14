import { render } from '@testing-library/react-native'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationRouter } from '@/src/notifications/NotificationRouter'

const JAR = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT'
const mocks = vi.hoisted(() => ({
  clear: vi.fn(),
  push: vi.fn(),
  response: null as unknown,
}))

vi.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  clearLastNotificationResponse: mocks.clear,
  useLastNotificationResponse: () => mocks.response,
}))
vi.mock('expo-router', () => ({ useRouter: () => ({ push: mocks.push }) }))

function tapped(url: unknown, actionIdentifier = DEFAULT_ACTION) {
  return { actionIdentifier, notification: { request: { content: { data: { url } } } } }
}

describe('NotificationRouter', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.response = null
  })

  it('opens the withdrawal a tapped reminder points to, once', async () => {
    mocks.response = tapped(`/jars/${JAR}/withdraw`)
    await render(<NotificationRouter />)
    expect(mocks.push).toHaveBeenCalledWith(`/jars/${JAR}/withdraw`)
    expect(mocks.clear).toHaveBeenCalled()
  })

  it('opens the jar a tapped weekly reminder points to', async () => {
    mocks.response = tapped(`/jars/${JAR}`)
    await render(<NotificationRouter />)
    expect(mocks.push).toHaveBeenCalledWith(`/jars/${JAR}`)
  })

  it('ignores links that are not reminder links', async () => {
    for (const url of ['/wallet', `/jars/${JAR}/edit`, 'https://example.com', `/jars/../withdraw`, 42]) {
      mocks.response = tapped(url)
      await render(<NotificationRouter />)
    }
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('does nothing until something is tapped', async () => {
    await render(<NotificationRouter />)
    mocks.response = tapped(`/jars/${JAR}/withdraw`, 'dismiss')
    await render(<NotificationRouter />)
    expect(mocks.push).not.toHaveBeenCalled()
  })
})
