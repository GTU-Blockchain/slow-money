import { address, isAddress } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig } from '@/src/config'
import { useSlowMoneyClient } from '@/src/jar/useSlowMoneyClient'

/** Past deposits and withdrawals of one jar. Empty in mock builds. */
export function useJarActivity(id: string) {
  const { chain } = useSeekerWallet()
  const { programId, useMocks } = appRuntimeConfig
  const createClient = useSlowMoneyClient()
  const query = useQuery({
    queryKey: ['jar-activity', chain, programId, id],
    enabled: !useMocks && isAddress(id) && Boolean(programId),
    queryFn: () => createClient().fetchJarActivity(address(id)),
  })
  return { activity: query.data ?? [], hasFailed: query.isError && !query.data }
}
