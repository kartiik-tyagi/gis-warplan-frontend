import { Box, Button, Chip, Divider, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import ClearIcon from '@mui/icons-material/Clear'
import CropSquareOutlinedIcon from '@mui/icons-material/CropSquareOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import GestureOutlinedIcon from '@mui/icons-material/GestureOutlined'
import NearMeOutlinedIcon from '@mui/icons-material/NearMeOutlined'
import NorthEastOutlinedIcon from '@mui/icons-material/NorthEastOutlined'
import PanoramaFishEyeIcon from '@mui/icons-material/PanoramaFishEye'
import PentagonOutlinedIcon from '@mui/icons-material/PentagonOutlined'
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import SquareFootOutlinedIcon from '@mui/icons-material/SquareFootOutlined'
import StraightenOutlinedIcon from '@mui/icons-material/StraightenOutlined'
import TimelineOutlinedIcon from '@mui/icons-material/TimelineOutlined'
import { useDirectoryStore } from '../../../features/directory/useDirectoryStore'

const GROUPS = [
  {
    title: 'Pointer',
    items: [
      { id: 'select', label: 'Select', icon: <NearMeOutlinedIcon fontSize="small" /> },
      { id: 'edit', label: 'Edit', icon: <EditOutlinedIcon fontSize="small" /> },
    ],
  },
  {
    title: 'Measure',
    items: [
      { id: 'measure-line', label: 'Distance', icon: <StraightenOutlinedIcon fontSize="small" /> },
      { id: 'measure-area', label: 'Area', icon: <SquareFootOutlinedIcon fontSize="small" /> },
    ],
  },
  {
    title: 'Draw',
    items: [
      { id: 'point', label: 'Point', icon: <PlaceOutlinedIcon fontSize="small" /> },
      { id: 'route', label: 'Route', icon: <TimelineOutlinedIcon fontSize="small" /> },
      { id: 'zone', label: 'Area / Zone', icon: <PentagonOutlinedIcon fontSize="small" /> },
      { id: 'line', label: 'Line', icon: <StraightenOutlinedIcon fontSize="small" /> },
      { id: 'arrow', label: 'Arrow', icon: <NorthEastOutlinedIcon fontSize="small" /> },
      { id: 'polygon', label: 'Polygon', icon: <PentagonOutlinedIcon fontSize="small" /> },
      { id: 'rectangle', label: 'Rectangle', icon: <CropSquareOutlinedIcon fontSize="small" /> },
      { id: 'circle', label: 'Circle', icon: <RadioButtonUncheckedIcon fontSize="small" /> },
      { id: 'ellipse', label: 'Ellipse', icon: <PanoramaFishEyeIcon fontSize="small" /> },
      { id: 'freehand', label: 'Freehand', icon: <GestureOutlinedIcon fontSize="small" /> },
    ],
  },
]

export function DrawToolsPanel() {
  const tool = useDirectoryStore((state) => state.tool)
  const setTool = useDirectoryStore((state) => state.setTool)
  const measure = useDirectoryStore((state) => state.measure)
  const setMeasure = useDirectoryStore((state) => state.setMeasure)
  const measureDurationSec = useDirectoryStore((state) => state.measureDurationSec)
  const setMeasureDurationSec = useDirectoryStore((state) => state.setMeasureDurationSec)

  return (
    <Stack spacing={1}>
      {measure ? (
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 1.25,
            py: 0.75,
            border: 1,
            borderColor: 'primary.main',
            borderRadius: 1,
            bgcolor: 'action.hover',
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.1 }}>
              Measurement
            </Typography>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {measure}
            </Typography>
          </Box>
          <Button
            size="small"
            startIcon={<ClearIcon fontSize="small" />}
            onClick={() => setMeasure('')}
            sx={{ textTransform: 'none', flexShrink: 0 }}
          >
            Clear
          </Button>
        </Stack>
      ) : null}

      {GROUPS.map((group, index) => (
        <Box key={group.title}>
          {index > 0 ? <Divider sx={{ mb: 1 }} /> : null}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', mb: 0.75 }}
          >
            {group.title}
          </Typography>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={tool}
            onChange={(_, next) => {
              if (next) setTool(next)
            }}
            sx={{
              display: 'grid',
              width: '100%',
              gridTemplateColumns: 'repeat(auto-fill, minmax(9rem, 1fr))',
              gap: 0.75,
              '& .MuiToggleButtonGroup-grouped': {
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: '6px !important',
                m: 0,
                px: 1,
                py: 0.75,
                justifyContent: 'flex-start',
                gap: 0.75,
                textTransform: 'none',
                fontSize: 12,
                fontWeight: 600,
              },
              '& .MuiToggleButton-root.Mui-selected': {
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
                borderColor: 'primary.main',
                '&:hover': { bgcolor: 'primary.dark' },
              },
            }}
          >
            {group.items.map((item) => (
              <ToggleButton key={item.id} value={item.id} aria-label={item.label}>
                {item.icon}
                <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.label}
                </Box>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
      ))}

      <TextField
        size="small"
        type="number"
        label="Keep measurement (seconds)"
        value={measureDurationSec}
        onChange={(event) => setMeasureDurationSec(event.target.value)}
        slotProps={{ htmlInput: { min: 0, step: 1 } }}
        helperText="0 = keep until next click"
        fullWidth
      />

      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', pt: 0.5 }}>
        <Chip size="small" label={`Active: ${tool}`} variant="outlined" />
        {tool !== 'select' ? (
          <Button size="small" onClick={() => setTool('select')} sx={{ textTransform: 'none' }}>
            Reset to Select
          </Button>
        ) : null}
      </Stack>
    </Stack>
  )
}
