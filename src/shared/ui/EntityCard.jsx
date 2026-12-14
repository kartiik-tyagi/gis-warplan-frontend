import { Box, Chip, Stack, Typography } from '@mui/material'
import { titleCase } from '../lib/titleCase'

/**
 * List row. With no meta, the name and icons share one line. A long name ellipsizes.
 * `active` paints the whole row green and does not add an Active label.
 */
export function EntityCard({
  title,
  chip,
  meta,
  leading,
  actions,
  selected = false,
  active = false,
  onClick,
}) {
  const oneLine = !meta
  const titled = typeof title === 'string' ? titleCase(title) : title
  const chipLabel = typeof chip === 'string' ? titleCase(chip) : chip
  const metaText = typeof meta === 'string' ? titleCase(meta) : meta
  return (
    <Box
      onClick={onClick}
      sx={{
        px: 1,
        py: oneLine ? 0.25 : 0.75,
        borderRadius: 1.5,
        border: 1,
        borderColor: active ? 'success.dark' : selected ? 'primary.main' : 'divider',
        bgcolor: active ? 'success.main' : 'background.paper',
        color: active ? 'success.contrastText' : 'text.primary',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', minWidth: 0, height: oneLine ? 40 : undefined }}>
        {leading || null}
        <Typography
          variant="subtitle2"
          noWrap
          title={typeof titled === 'string' ? titled : undefined}
          sx={{
            flex: 1,
            minWidth: 0,
            fontWeight: 600,
            lineHeight: 1,
            display: 'flex',
            alignItems: 'center',
            height: oneLine ? '100%' : undefined,
            color: 'inherit',
          }}
        >
          {titled}
        </Typography>
        {chipLabel ? (typeof chipLabel === 'string' ? <Chip size="small" label={chipLabel} color="success" /> : chipLabel) : null}
        {oneLine && actions ? (
          <Stack
            direction="row"
            spacing={0}
            sx={{
              alignItems: 'center',
              flexShrink: 0,
              color: 'inherit',
              '& .MuiIconButton-colorInherit, & .MuiIconButton-root:not(.MuiIconButton-colorError):not(.MuiIconButton-colorPrimary)': { color: 'inherit' },
              '& .MuiIconButton-root.Mui-disabled': { color: 'inherit', opacity: 0.3 },
            }}
            onClick={(event) => event.stopPropagation()}
          >
            {actions}
          </Stack>
        ) : null}
      </Stack>
      {oneLine ? null : (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mt: 0.25, minHeight: 28, minWidth: 0 }}>
          <Typography variant="caption" color={active ? 'inherit' : 'text.secondary'} noWrap sx={{ flex: 1, minWidth: 0 }}>
            {metaText}
          </Typography>
          {actions ? (
            <Stack direction="row" spacing={0} sx={{ alignItems: 'center', flexShrink: 0 }} onClick={(event) => event.stopPropagation()}>
              {actions}
            </Stack>
          ) : null}
        </Stack>
      )}
    </Box>
  )
}
