import { Box, Stack } from '@mui/material'

/**
 * Equal-width form grid sized by the space available to the form, including
 * when the browser is zoomed or the work window is resized.
 * Fields in a row share the row equally. When the form is narrow, they stack.
 */
export function FormGrid({ children, columns = 2, sx }) {
  const count = Math.max(1, Number(columns) || 2)
  return (
    <Box sx={{ containerType: 'inline-size', width: '100%', minWidth: 0 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          gap: 1.25,
          alignItems: 'start',
          width: '100%',
          minWidth: 0,
          '& > *': {
            width: '100%',
            minWidth: 0,
            maxWidth: '100%',
          },
          '@container (min-width: 30rem)': {
            gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
          },
          ...sx,
        }}
      >
        {children}
      </Box>
    </Box>
  )
}

/**
 * Field row whose columns share the available width equally.
 * Empty tracks collapse, so a single field fills the row and paired fields
 * each take half. Narrow forms stack the fields.
 */
export function FormRow({ children, sx }) {
  return (
    <Box sx={{ containerType: 'inline-size', width: '100%', minWidth: 0 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))',
          gap: 1.25,
          alignItems: 'start',
          width: '100%',
          minWidth: 0,
          '& > *': {
            width: '100%',
            minWidth: 0,
            maxWidth: '100%',
          },
          ...sx,
        }}
      >
        {children}
      </Box>
    </Box>
  )
}

/** Full-width column for editors, so forms use the width of the work window. */
export function EditorColumn({ children }) {
  return (
    <Stack spacing={1.25} sx={{ maxWidth: 'none', width: '100%', minWidth: 0 }}>
      {children}
    </Stack>
  )
}
