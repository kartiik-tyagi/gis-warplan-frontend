import { Box, Stack } from '@mui/material'

/** Responsive 2-column grid for dense Standard Data forms. */
export function FormGrid({ children, columns = 2, sx }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: '1fr',
          sm: columns === 3 ? '1fr 1fr 1fr' : '1fr 1fr',
        },
        gap: 1,
        ...sx,
      }}
    >
      {children}
    </Box>
  )
}

/** Narrow column wrapper for editors (~720–800px). */
export function EditorColumn({ children, maxWidth = 760 }) {
  return (
    <Stack spacing={1.25} sx={{ maxWidth, width: '100%' }}>
      {children}
    </Stack>
  )
}
