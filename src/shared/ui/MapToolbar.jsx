import { useState } from 'react'
import { Box, Button, Divider, IconButton, Tooltip, useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import CropSquareOutlinedIcon from '@mui/icons-material/CropSquareOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import GestureOutlinedIcon from '@mui/icons-material/GestureOutlined'
import CircleOutlinedIcon from '@mui/icons-material/CircleOutlined'
import ConstructionOutlinedIcon from '@mui/icons-material/ConstructionOutlined'
import NearMeOutlinedIcon from '@mui/icons-material/NearMeOutlined'
import PentagonOutlinedIcon from '@mui/icons-material/PentagonOutlined'
import SquareFootOutlinedIcon from '@mui/icons-material/SquareFootOutlined'
import StraightenOutlinedIcon from '@mui/icons-material/StraightenOutlined'
import { useDemoUiStore } from '../../features/demo/useDemoUiStore'
import { useDirectoryStore } from '../../features/directory/useDirectoryStore'
import { useNavigation } from '../../features/directory/useNavigation'
import { NavIcon } from './navIcons'

/** Oval-looking circle so ellipse is distinct from circle. */
function EllipseIcon(props) {
  return <CircleOutlinedIcon {...props} sx={{ transform: 'scaleX(1.55)', ...(props.sx || {}) }} />
}

const POINTER_MEASURE_ITEMS = [
  { id: 'select', label: 'Select', icon: NearMeOutlinedIcon, kind: 'tool' },
  { id: 'edit', label: 'Edit Shape', icon: EditOutlinedIcon, kind: 'tool' },
  { id: 'measure-line', label: 'Measure Distance', icon: StraightenOutlinedIcon, kind: 'tool' },
  { id: 'measure-area', label: 'Measure Area', icon: SquareFootOutlinedIcon, kind: 'tool' },
]

const AIR_ITEMS = [
  { id: 'polygon', label: 'Air Polygon', icon: PentagonOutlinedIcon, kind: 'air' },
  { id: 'rectangle', label: 'Air Rectangle', icon: CropSquareOutlinedIcon, kind: 'air' },
  { id: 'circle', label: 'Air Circle', icon: CircleOutlinedIcon, kind: 'air' },
  { id: 'ellipse', label: 'Air Ellipse', icon: EllipseIcon, kind: 'air' },
]

const DRAW_ITEMS = [...POINTER_MEASURE_ITEMS, ...AIR_ITEMS]

const GROUP_ICON = {
  tools: 'layers',
  plan: 'plan',
  game: 'dice',
  admin: 'settings',
}

export function ShowMapTools({ onClick, pressed = false }) {
  return (
    <Tooltip title={pressed ? 'Hide tools' : 'Show tools'}>
      <IconButton aria-label={pressed ? 'Hide tools' : 'Show tools'} aria-pressed={pressed} color={pressed ? 'primary' : 'default'} onClick={onClick}>
        <ConstructionOutlinedIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  )
}

function ToolButton({ item, selected, onSelect, placement }) {
  return (
    <Tooltip title={item.label} placement={placement}>
      <IconButton
        size="small"
        aria-label={item.label}
        aria-pressed={selected}
        color={selected ? 'primary' : 'default'}
        onClick={() => onSelect(item.id)}
        sx={{ width: 32, height: 32 }}
      >
        <NavIcon name={item.icon} />
      </IconButton>
    </Tooltip>
  )
}

export function MapToolbar({ orientation = 'horizontal', activeId, onSelect, onHide }) {
  const groups = useNavigation()
  const demoEnabled = useDemoUiStore((state) => state.enabled)
  const drawTool = useDirectoryStore((state) => state.tool)
  const drawingFor = useDirectoryStore((state) => state.drawingFor)
  const setDrawTool = useDirectoryStore((state) => state.setTool)
  const setAirTool = useDirectoryStore((state) => state.setAirTool)
  const theme = useTheme()
  const compact = useMediaQuery(theme.breakpoints.down('md'))
  const vertical = orientation === 'vertical'
  const [openGroups, setOpenGroups] = useState(['tools', 'draw-bar', 'admin'])
  const placement = vertical ? 'right' : 'bottom'

  const toggle = (id) => {
    setOpenGroups((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  return (
    <Box
      role="toolbar"
      aria-label="Tools"
      aria-orientation={orientation}
      sx={{
        display: 'flex',
        flexDirection: vertical ? 'column' : 'row',
        alignItems: vertical ? 'stretch' : 'center',
        flexShrink: 0,
        width: vertical ? 48 : '100%',
        height: vertical ? '100%' : 'auto',
        minHeight: vertical ? 0 : 40,
        overflowX: vertical ? 'hidden' : 'auto',
        overflowY: vertical ? 'auto' : 'hidden',
        gap: 0.25,
        px: 0.5,
        py: 0.25,
        bgcolor: 'background.paper',
        borderColor: 'divider',
        borderRight: vertical ? 1 : 0,
        borderBottom: vertical ? 0 : 1,
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {onHide ? (
        <Tooltip title="Hide tools">
          <IconButton aria-label="Hide tools" size="small" onClick={onHide}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}
      {groups.map((group, index) => {
        const open = openGroups.includes(group.id)
        return (
          <Box
            key={group.id}
            sx={{
              display: 'flex',
              flexDirection: vertical ? 'column' : 'row',
              alignItems: vertical ? 'stretch' : 'center',
              flexShrink: 0,
              minWidth: 0,
            }}
          >
            {index > 0 ? <Divider orientation={vertical ? 'horizontal' : 'vertical'} flexItem sx={{ mx: vertical ? 0.5 : 0.25, my: vertical ? 0.25 : 0.75 }} /> : null}
            {vertical || compact ? (
              <Tooltip title={group.label} placement={placement}>
                <IconButton size="small" aria-label={group.label} aria-expanded={open} color={open ? 'primary' : 'default'} onClick={() => toggle(group.id)}>
                  <NavIcon name={GROUP_ICON[group.id] || group.items[0]?.icon || 'layers'} />
                </IconButton>
              </Tooltip>
            ) : (
              <Button
                size="small"
                aria-expanded={open}
                onClick={() => toggle(group.id)}
                sx={{
                  flexShrink: 0,
                  textTransform: 'none',
                  minWidth: 0,
                  height: 32,
                  px: 0.75,
                  py: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  color: open ? 'text.primary' : 'text.secondary',
                  justifyContent: 'flex-start',
                  lineHeight: 1,
                }}
              >
                {group.label}
              </Button>
            )}
            {open
              ? group.items.map((item) => (
                  <ToolButton
                    key={item.id}
                    item={item}
                    selected={item.id === 'demo-ui' ? demoEnabled : activeId === item.id}
                    onSelect={onSelect}
                    placement={placement}
                  />
                ))
              : null}
          </Box>
        )
      })}
      <Box
        sx={{
          display: 'flex',
          flexDirection: vertical ? 'column' : 'row',
          alignItems: vertical ? 'stretch' : 'center',
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <Divider orientation={vertical ? 'horizontal' : 'vertical'} flexItem sx={{ mx: vertical ? 0.5 : 0.25, my: vertical ? 0.25 : 0.75 }} />
        {vertical || compact ? (
          <Tooltip title="Draw & Measure" placement={placement}>
            <IconButton
              size="small"
              aria-label="Draw & Measure"
              aria-expanded={openGroups.includes('draw-bar')}
              color={openGroups.includes('draw-bar') ? 'primary' : 'default'}
              onClick={() => toggle('draw-bar')}
              sx={{ width: 32, height: 32 }}
            >
              <GestureOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        ) : (
          <Button
            size="small"
            aria-expanded={openGroups.includes('draw-bar')}
            onClick={() => toggle('draw-bar')}
            sx={{
              flexShrink: 0,
              textTransform: 'none',
              minWidth: 0,
              height: 32,
              px: 0.75,
              py: 0,
              display: 'inline-flex',
              alignItems: 'center',
              color: openGroups.includes('draw-bar') ? 'text.primary' : 'text.secondary',
              justifyContent: 'flex-start',
              lineHeight: 1,
            }}
          >
            Draw
          </Button>
        )}
        {openGroups.includes('draw-bar')
          ? DRAW_ITEMS.map((item) => {
              const Icon = item.icon
              const selected = item.kind === 'air'
                ? drawingFor === 'air' && drawTool === item.id
                : drawingFor !== 'air' && drawingFor !== 'land' && drawTool === item.id
              return (
                <Tooltip key={item.id} title={item.label} placement={placement}>
                  <IconButton
                    size="small"
                    aria-label={item.label}
                    aria-pressed={selected}
                    color={selected ? 'primary' : 'default'}
                    onClick={() => {
                      if (selected && item.id !== 'select') {
                        setDrawTool('select')
                        return
                      }
                      if (item.kind === 'air') setAirTool(item.id)
                      else setDrawTool(item.id)
                    }}
                    sx={{ width: 32, height: 32 }}
                  >
                    <Icon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )
            })
          : null}
      </Box>
    </Box>
  )
}
