import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { SECTION_PANEL, SECTION_ROUTE, sectionFromPath } from '../../shared/auth/access'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { DEMO_SECTIONS, useDemoUiStore } from '../demo/useDemoUiStore'
import { useChromeBus } from './useChromeBus'
import { useSessionStore } from './useSessionStore'

export function useSections() {
  const baseSections = useSessionStore((state) => state.session?.sections ?? EMPTY_LIST)
  const demoEnabled = useDemoUiStore((state) => state.enabled)
  const openMessenger = useDemoUiStore((state) => state.openMessenger)
  const sections = useMemo(
    () => (demoEnabled ? [...baseSections, ...DEMO_SECTIONS] : baseSections),
    [baseSections, demoEnabled],
  )
  const openPanel = useChromeBus((state) => state.open)
  const pinnedPanel = useChromeBus((state) => state.pinnedPanel)
  const navigate = useNavigate()
  const location = useLocation()
  const dockSection = Object.entries(SECTION_PANEL).find(([, panel]) => panel === pinnedPanel)?.[0] ?? null
  const dockSectionId = dockSection && sections.some((section) => section.id === dockSection) ? dockSection : null
  const routeSection = sectionFromPath(location.pathname, location.search)
  const selected = routeSection && sections.some((section) => section.id === routeSection.id)
    ? routeSection.id
    : dockSectionId

  const isSelected = (id) => id === selected || (dockSectionId != null && id === dockSectionId)

  const select = (id) => {
    if (id === 'messenger') {
      openMessenger()
    }
    const route = SECTION_ROUTE[id]
    if (route) {
      // The work window and the dock open and close independently.
      navigate(route)
      return
    }
    const panel = SECTION_PANEL[id]
    if (!panel) return
    openPanel(panel)
  }

  return { sections, sectionId: selected, dockSectionId, isSelected, select }
}
