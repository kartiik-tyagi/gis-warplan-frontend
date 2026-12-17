import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Box, IconButton, Tooltip } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import { IconPreview } from '../../shared/ui/IconPicker'
import { useDockPlacement } from '../../shared/ui/ToolDock'
import { sortAlpha } from '../../shared/lib/alphaSort'
import { placeableTypes } from './nodeRules'
import { ORBAT_TYPE_DRAG } from './useOrbatPicture'

/** Icon rail of placeable node types, opposite the dock. The name is the tooltip. */
export function OrbatTypePalette({ types, nodes, iconTheme, homeSideId = null, levels = [] }) {
  const theme = useTheme()
  const narrow = useMediaQuery(theme.breakpoints.down('md'))
  const edge = useDockPlacement((state) => state.edge)
  const [host, setHost] = useState(null)
  const listed = sortAlpha(placeableTypes(types, nodes, homeSideId, levels), (type) => type.name)
  const alongTop = narrow || edge === 'bottom'
  const placement = alongTop ? 'bottom' : edge === 'start' ? 'left' : 'right'

  useEffect(() => {
    setHost(document.querySelector('.situation-map'))
  }, [])

  if (!host || !listed.length) return null

  const palette = (
    <Box
      role="toolbar"
      aria-label="Node types"
      aria-orientation={alongTop ? 'horizontal' : 'vertical'}
      sx={{
        position: 'absolute',
        zIndex: 6,
        display: 'flex',
        alignItems: 'center',
        bgcolor: 'background.paper',
        borderColor: 'divider',
        pointerEvents: 'auto',
        ...(alongTop
          ? {
              top: 0,
              left: 48,
              right: 0,
              height: 40,
              flexDirection: 'row',
              borderBottom: 1,
              overflowX: 'auto',
              overflowY: 'hidden',
            }
          : edge === 'start'
            ? {
                top: 0,
                right: 0,
                bottom: 0,
                width: 40,
                flexDirection: 'column',
                borderLeft: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
              }
            : {
                top: 0,
                left: 0,
                bottom: 0,
                width: 40,
                flexDirection: 'column',
                borderRight: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
              }),
      }}
    >
      {listed.map((type) => (
        <Tooltip key={type.id} title={type.name} placement={placement}>
          <IconButton
            size="small"
            draggable
            aria-label={type.name}
            onDragStart={(event) => {
              event.dataTransfer.setData(ORBAT_TYPE_DRAG, String(type.id))
              event.dataTransfer.setData('text/plain', `orbat-type:${type.id}`)
              event.dataTransfer.effectAllowed = 'copy'
            }}
            sx={{
              width: 32,
              height: 32,
              m: 0.5,
              flexShrink: 0,
              borderRadius: 1,
              cursor: 'grab',
              '&:active': { cursor: 'grabbing' },
              '& img, & svg': { pointerEvents: 'none' },
            }}
          >
            {type.iconPath ? <IconPreview path={type.iconPath} size={20} theme={iconTheme} /> : null}
          </IconButton>
        </Tooltip>
      ))}
    </Box>
  )

  return createPortal(palette, host)
}
