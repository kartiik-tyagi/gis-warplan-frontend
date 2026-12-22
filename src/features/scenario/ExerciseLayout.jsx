import { useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Box } from '@mui/material'
import { SECTION_ROUTE, sectionFromPath } from '../../shared/auth/access'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { titleCase } from '../../shared/lib/titleCase'
import { headingBandColor } from '../../shared/ui/HeadingRow'
import { PagedTabBar } from '../../shared/ui/PagedTabBar'
import { scrollbarSx } from '../../shared/ui/scrollbar'
import { useSessionStore } from '../session/useSessionStore'

/**
 * Scrollable page body inside the work window. The map stays mounted behind it.
 * Header tabs: pass {@code tabs}/{@code tab}/{@code onTabChange} for in-page tabs (VA/VP),
 * otherwise sibling menu sections with the same kicker (Map Servers / Layers / …).
 */
export function ExerciseLayout({
  actions,
  children,
  hideHeader = false,
  tabs = null,
  tab = '',
  onTabChange = null,
}) {
  const refresh = useSessionStore((state) => state.refresh)
  const sections = useSessionStore((state) => state.session?.sections ?? EMPTY_LIST)
  const location = useLocation()
  const navigate = useNavigate()
  const current = sectionFromPath(location.pathname, location.search)

  useEffect(() => {
    refresh().catch(() => {})
  }, [refresh])

  const siblings = useMemo(() => {
    if (!current) return EMPTY_LIST
    const self = sections.find((section) => section.id === current.id)
    if (!self?.kicker) return EMPTY_LIST
    return sections.filter((section) => section.kicker === self.kicker && SECTION_ROUTE[section.id])
  }, [current, sections])

  const pageTabs = Array.isArray(tabs) && tabs.length > 1 ? tabs : null
  const siblingTabs = !pageTabs && siblings.length > 1
    ? siblings.map((section) => ({ id: section.id, label: titleCase(section.label) }))
    : null
  const headerTabs = pageTabs || siblingTabs
  const showTabs = Boolean(headerTabs?.length)
  const showHeader = !hideHeader && (showTabs || Boolean(actions))

  return (
    <Box
      sx={{
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.paper',
        color: 'text.primary',
      }}
    >
      {showHeader ? (
        <Box
          sx={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            px: showTabs ? 0.5 : { xs: 1.5, sm: 2 },
            py: showTabs ? 0 : 0.5,
            borderBottom: 1,
            borderColor: 'divider',
            bgcolor: headingBandColor,
            minHeight: 36,
            zIndex: 5,
          }}
        >
          {showTabs ? (
            <PagedTabBar
              tabs={headerTabs}
              value={pageTabs ? tab : (current?.id || '')}
              onChange={(id) => {
                if (pageTabs) {
                  onTabChange?.(id)
                  return
                }
                const route = SECTION_ROUTE[id]
                if (route) navigate(route)
              }}
              height={36}
              divider={false}
            />
          ) : (
            <Box sx={{ flex: 1, minWidth: 0 }} />
          )}
          {actions ? (
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center', flexShrink: 0, pr: showTabs ? 1 : 0 }}>
              {actions}
            </Box>
          ) : null}
        </Box>
      ) : null}
      <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', ...scrollbarSx }}>
        <Box sx={{ width: '100%', maxWidth: 'none', minWidth: 0, containerType: 'inline-size', px: { xs: 1.5, sm: 2 }, py: 1.5 }}>
          {children}
        </Box>
      </Box>
    </Box>
  )
}
