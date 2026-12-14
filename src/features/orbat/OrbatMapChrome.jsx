import { Box, Chip, Divider, Paper, Stack, Typography } from '@mui/material'
import { useOrbatPicture } from './useOrbatPicture'

function typeOf(types, node) {
  return types.find((type) => String(type.id) === String(node?.nodeTypeId)) || null
}

function samePlace(nodes) {
  if (nodes.length < 2) return false
  const firstLat = Number(nodes[0].latitude).toFixed(4)
  const firstLon = Number(nodes[0].longitude).toFixed(4)
  return nodes.every((node) => Number(node.latitude).toFixed(4) === firstLat && Number(node.longitude).toFixed(4) === firstLon)
}

function HoverRow({ label, value }) {
  if (!value) return null
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, flexShrink: 0 }}>
        {label}
      </Typography>
      <Typography variant="caption" color="text.primary" sx={{ textAlign: 'right', wordBreak: 'break-word' }}>
        {value}
      </Typography>
    </Stack>
  )
}

function HoverCard({ hover, nodes, types }) {
  if (!hover?.nodeIds?.length) return null
  const shown = hover.nodeIds.map((id) => nodes.find((node) => node.id === id)).filter(Boolean)
  if (!shown.length) return null
  const single = shown.length === 1 ? shown[0] : null
  const parent = single ? nodes.find((node) => node.id === single.parentId) : null
  return (
    <Paper
      elevation={8}
      sx={{
        position: 'fixed',
        left: hover.x + 14,
        top: hover.y + 14,
        zIndex: 1400,
        minWidth: 220,
        maxWidth: 290,
        pointerEvents: 'none',
        bgcolor: 'background.paper',
        color: 'text.primary',
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        overflow: 'hidden',
      }}
    >
      <Box sx={{ height: 4, bgcolor: 'primary.main' }} />
      {single ? (
        <Box sx={{ px: 1.5, py: 1.25 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.25 }}>
              {single.name}
            </Typography>
            <Chip
              size="small"
              label={typeOf(types, single)?.name || 'Node'}
              color="primary"
              variant="outlined"
              sx={{ height: 20, fontSize: 10, fontWeight: 700, '& .MuiChip-label': { px: 0.75 } }}
            />
          </Stack>
          {(single.code || single.location_name || parent || single.airAllotted) ? (
            <>
              <Divider sx={{ mb: 0.75 }} />
              <Stack spacing={0.4}>
                <HoverRow label="Alias" value={single.code} />
                <HoverRow label="Location" value={single.location_name} />
                <HoverRow label="Orbatted To" value={parent?.name} />
                <HoverRow label="Aircraft" value={single.airAllotted ? `${single.airAllotted} allotted` : ''} />
              </Stack>
            </>
          ) : null}
        </Box>
      ) : (
        <Box sx={{ px: 1.5, py: 1.25 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {shown.length} Units
            </Typography>
            <Chip
              size="small"
              label={samePlace(shown) ? 'Co-located' : 'Cluster'}
              color="primary"
              sx={{ height: 20, fontSize: 10, fontWeight: 700, '& .MuiChip-label': { px: 0.75 } }}
            />
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
            {samePlace(shown) ? 'They share one position.' : 'Zoom in to separate them.'}
          </Typography>
          <Divider sx={{ mb: 0.75 }} />
          <Stack spacing={0.4}>
            {shown.slice(0, 6).map((node) => (
              <Stack key={node.id} direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography variant="caption" sx={{ fontWeight: 600 }} noWrap>
                  {node.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {typeOf(types, node)?.name || 'Node'}
                </Typography>
              </Stack>
            ))}
            {shown.length > 6 ? (
              <Typography variant="caption" color="primary.main" sx={{ fontWeight: 600, pt: 0.25 }}>
                +{shown.length - 6} more
              </Typography>
            ) : null}
          </Stack>
        </Box>
      )}
    </Paper>
  )
}

/** Hover details for ORBAT symbols on the map. */
export function OrbatMapChrome({ nodes, types }) {
  const hover = useOrbatPicture((state) => state.hover)
  const pictured = useOrbatPicture((state) => state.nodes)
  return <HoverCard hover={hover} nodes={pictured.length ? pictured : nodes} types={types} />
}
