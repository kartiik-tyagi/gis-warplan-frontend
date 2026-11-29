import { useMemo } from 'react'
import { useSessionStore } from '../../features/session/useSessionStore'
import { EMPTY_LIST } from '../../shared/lib/empty'

const DEMO_TOOL = { id: 'demo-ui', label: 'Demo UI layouts', icon: 'simulation' }

/** Navigation comes from session functionalities, plus the local demo-ui tool. */
export function useNavigation() {
  const navigation = useSessionStore((state) => state.session?.navigation ?? EMPTY_LIST)
  return useMemo(() => {
    const groups = navigation.map((group) => ({
      ...group,
      items: [...(group.items || [])],
    }))
    const tools = groups.find((group) => group.id === 'tools')
    if (tools) {
      if (!tools.items.some((item) => item.id === DEMO_TOOL.id)) {
        tools.items.push({ ...DEMO_TOOL })
      }
      return groups
    }
    return [...groups, { id: 'tools', label: 'Tools', items: [{ ...DEMO_TOOL }] }]
  }, [navigation])
}

export function useSignedUserId() {
  return useSessionStore((state) => state.session?.profile?.id || null)
}
