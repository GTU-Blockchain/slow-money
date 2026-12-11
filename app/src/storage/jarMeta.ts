import AsyncStorage from '@react-native-async-storage/async-storage'

const JAR_META_KEY_PREFIX = 'slowmoney:jarMeta:'

/**
 * Off-chain display metadata for a savings jar.
 * Stored locally on the device (never on-chain); the chain only enforces custody and delay.
 */
export interface JarMeta {
  name: string
  goalTry: number | null
}

function jarMetaKey(jarAddress: string): string {
  return `${JAR_META_KEY_PREFIX}${jarAddress}`
}

function parseStoredMeta(raw: string | null): JarMeta | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const record = parsed as Record<string, unknown>
    if (typeof record.name !== 'string') return null
    const goalTry =
      typeof record.goalTry === 'number' && Number.isFinite(record.goalTry) && record.goalTry > 0
        ? record.goalTry
        : null
    return { name: record.name, goalTry }
  } catch {
    return null
  }
}

export async function getJarMeta(jarAddress: string): Promise<JarMeta | null> {
  const raw = await AsyncStorage.getItem(jarMetaKey(jarAddress))
  return parseStoredMeta(raw)
}

export async function saveJarMeta(jarAddress: string, meta: JarMeta): Promise<void> {
  const normalized: JarMeta = {
    name: meta.name.trim(),
    goalTry: meta.goalTry !== null && Number.isFinite(meta.goalTry) && meta.goalTry > 0 ? meta.goalTry : null,
  }
  await AsyncStorage.setItem(jarMetaKey(jarAddress), JSON.stringify(normalized))
}

export async function deleteJarMeta(jarAddress: string): Promise<void> {
  await AsyncStorage.removeItem(jarMetaKey(jarAddress))
}

export async function getJarMetas(jarAddresses: readonly string[]): Promise<Record<string, JarMeta>> {
  if (jarAddresses.length === 0) return {}
  const keys = jarAddresses.map(jarMetaKey)
  const entries = await AsyncStorage.multiGet(keys)
  const result: Record<string, JarMeta> = {}
  for (let i = 0; i < jarAddresses.length; i += 1) {
    const parsed = parseStoredMeta(entries[i]?.[1] ?? null)
    if (parsed) {
      result[jarAddresses[i]] = parsed
    }
  }
  return result
}
