import { useEffect, useMemo } from 'react'
import { Box, Stack } from '@mui/material'
import { PagedTabBar } from './PagedTabBar'
import { SearchSelect } from './SearchSelect'
import { EnumSelect } from './EnumSelect'
import { isShortEnum } from './stdForm'
import { ExerciseLayout } from '../../features/scenario/ExerciseLayout'
import { useSessionStore } from '../../features/session/useSessionStore'
import { sortAlpha } from '../lib/alphaSort'
import { isSideBound, primarySideId } from '../auth/sessionScope'

/**
 * Shared Standard Data hub chrome: layout actions (create), side picker, service tabs.
 * Side-bound users skip the Side picker — they only see their own data.
 */
export function StandardDataHub({
  sides = [],
  sideId,
  onSideChange,
  tabs = [],
  tab,
  onTabChange,
  canEdit = false,
  createAction = null,
  children,
}) {
  const session = useSessionStore((state) => state.session)
  const bound = isSideBound(session)
  const boundId = primarySideId(session)
  const orderedSides = useMemo(() => sortAlpha(sides, (side) => side.name), [sides])
  const hideSidePicker = bound || orderedSides.length <= 1
  const SideControl = isShortEnum(orderedSides) ? EnumSelect : SearchSelect

  useEffect(() => {
    if (!orderedSides.length || !onSideChange) return
    if (bound && boundId) {
      if (String(sideId) !== boundId && orderedSides.some((side) => String(side.id) === boundId)) {
        onSideChange(boundId)
      } else if (!sideId && orderedSides.length === 1) {
        onSideChange(String(orderedSides[0].id))
      }
      return
    }
    if (!sideId && orderedSides.length === 1) onSideChange(String(orderedSides[0].id))
  }, [bound, boundId, sideId, orderedSides, onSideChange])

  return (
    <ExerciseLayout actions={canEdit && sideId ? createAction : null}>
      <Stack spacing={1.25}>
        {hideSidePicker ? null : (
          <Box sx={{ width: '100%', maxWidth: 'none' }}>
            <SideControl
              size="small"
              label="Side"
              options={orderedSides}
              value={sideId}
              onChange={onSideChange}
              getOptionLabel={(side) => side.name}
              getOptionValue={(side) => String(side.id)}
            />
          </Box>
        )}
        {!sideId ? null : (
          <>
            {tabs.length > 1 ? (
              <PagedTabBar
                tabs={tabs}
                value={tabs.some((item) => item.id === tab) ? tab : tabs[0]?.id}
                onChange={onTabChange}
              />
            ) : null}
            {children}
          </>
        )}
      </Stack>
    </ExerciseLayout>
  )
}
