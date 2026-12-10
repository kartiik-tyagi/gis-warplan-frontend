import { Alert, Box, Stack, Typography } from '@mui/material'
import { PagedTabBar } from './PagedTabBar'
import { SearchSelect } from './SearchSelect'
import { EnumSelect } from './EnumSelect'
import { isShortEnum } from './stdForm'
import { ExerciseLayout } from '../../features/scenario/ExerciseLayout'

/**
 * Shared Standard Data hub chrome: layout actions (create), side picker, service tabs.
 */
export function StandardDataHub({
  sides = [],
  sideId,
  onSideChange,
  tabs = [],
  tab,
  onTabChange,
  canEdit = false,
  viewOnlyMessage,
  createAction = null,
  children,
}) {
  const SideControl = isShortEnum(sides) ? EnumSelect : SearchSelect

  return (
    <ExerciseLayout actions={canEdit && sideId ? createAction : null}>
      <Stack spacing={1.25}>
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
        {!canEdit && viewOnlyMessage ? <Alert severity="info">{viewOnlyMessage}</Alert> : null}
        {!sideId ? (
          <Typography variant="body2" color="text.secondary">Choose a side.</Typography>
        ) : (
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
