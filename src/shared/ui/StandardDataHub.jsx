import { useEffect } from 'react'
import { Box, Stack } from '@mui/material'
import { PagedTabBar } from './PagedTabBar'
import { SearchSelect } from './SearchSelect'
import { EnumSelect } from './EnumSelect'
import { isShortEnum } from './stdForm'
import { ExerciseLayout } from '../../features/scenario/ExerciseLayout'
import { useSessionStore } from '../../features/session/useSessionStore'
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
  const hideSidePicker = bound || sides.length <= 1
  const SideControl = isShortEnum(sides) ? EnumSelect : SearchSelect

  useEffect(() => {
    if (!sides.length || !onSideChange) return
    if (bound && boundId) {
      if (String(sideId) !== boundId && sides.some((side) => String(side.id) === boundId)) {
        onSideChange(boundId)
      } else if (!sideId && sides.length === 1) {
        onSideChange(String(sides[0].id))
      }
      return
    }
    if (!sideId && sides.length === 1) onSideChange(String(sides[0].id))
  }, [bound, boundId, sideId, sides, onSideChange])

  return (
    <ExerciseLayout actions={canEdit && sideId ? createAction : null}>
      <Stack spacing={1.25}>
        {hideSidePicker ? null : (
          <Box sx={{ maxWidth: 360 }}>
            <SideControl
              size="small"
              label="Side"
              options={sides}
              value={sideId}
              onChange={onSideChange}
              getOptionLabel={(side) => side.name}
              getOptionValue={(side) => String(side.id)}
            />
          </Box>
        )}
        {!sideId ? null : (
          <>
            <PagedTabBar
              tabs={tabs}
              value={tabs.some((item) => item.id === tab) ? tab : tabs[0]?.id}
              onChange={onTabChange}
            />
            {children}
          </>
        )}
      </Stack>
    </ExerciseLayout>
  )
}
