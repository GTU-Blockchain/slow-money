import AsyncStorage from '@react-native-async-storage/async-storage'
import { beforeEach, describe, expect, it } from 'vitest'
import { deleteJarMeta, getJarMeta, getJarMetas, saveJarMeta } from '@/src/storage/jarMeta'

describe('jarMeta AsyncStorage store', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
  })

  it('saves, reads, batch-reads, and deletes local jar metadata keyed by jar address', async () => {
    const jarA = 'JarAddressA11111111111111111111111111111111'
    const jarB = 'JarAddressB11111111111111111111111111111111'

    expect(await getJarMeta(jarA)).toBeNull()

    await saveJarMeta(jarA, { name: '  Laptop  ', goalTry: 40_000 })
    await saveJarMeta(jarB, { name: 'Rainy Day', goalTry: null })

    expect(await getJarMeta(jarA)).toEqual({ name: 'Laptop', goalTry: 40_000 })
    expect(await getJarMeta(jarB)).toEqual({ name: 'Rainy Day', goalTry: null })

    const batch = await getJarMetas([jarA, jarB, 'MissingJar'])
    expect(batch).toEqual({
      [jarA]: { name: 'Laptop', goalTry: 40_000 },
      [jarB]: { name: 'Rainy Day', goalTry: null },
    })

    await deleteJarMeta(jarA)
    expect(await getJarMeta(jarA)).toBeNull()
  })

  it('normalizes invalid goals to null and handles corrupted storage gracefully', async () => {
    const jar = 'JarAddressC11111111111111111111111111111111'
    await saveJarMeta(jar, { name: 'Test', goalTry: -10 })
    expect(await getJarMeta(jar)).toEqual({ name: 'Test', goalTry: null })

    await AsyncStorage.setItem(`slowmoney:jarMeta:${jar}`, '{not-valid-json')
    expect(await getJarMeta(jar)).toBeNull()
  })
})
