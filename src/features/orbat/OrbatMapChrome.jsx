import { useEffect, useState } from 'react'
import { Box, Chip, Divider, ListSubheader, Menu, MenuItem, Paper, Stack, Typography } from '@mui/material'
import { AIRBASE_CODE } from '../air/airModel'
import { allowedChildren } from './nodeRules'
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
    <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="baseline">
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
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mb: 0.75 }}>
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
                <HoverRow label="Code" value={single.code} />
                <HoverRow label="Location" value={single.location_name} />
                <HoverRow label="Parent" value={parent?.name} />
                <HoverRow label="Aircraft" value={single.airAllotted ? `${single.airAllotted} allotted` : ''} />
              </Stack>
            </>
          ) : null}
        </Box>
      ) : (
        <Box sx={{ px: 1.5, py: 1.25 }}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mb: 0.5 }}>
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
              <Stack key={node.id} direction="row" spacing={1} justifyContent="space-between" alignItems="center">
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

/** Hover details and the map right-click menu. A cluster asks which resource you mean before any action. */
export function OrbatMapChrome({
  nodes, types, editable, canMark, canHold, canAllotAir, marked,
  onAdd, onEdit, onDelete, onMark, onUpdate, onHold, onAllotAir,
}) {
  const hover = useOrbatPicture((state) => state.hover)
  const menu = useOrbatPicture((state) => state.menu)
  const closeMenu = useOrbatPicture((state) => state.closeMenu)
  const [parentId, setParentId] = useState(null)
  const [resourceId, setResourceId] = useState(null)
  useEffect(() => {
    if (!menu) {
      setParentId(null)
      setResourceId(null)
      return
    }
    if (menu.nodeIds?.length === 1) {
      setResourceId(menu.nodeIds[0])
      return
    }
    if (!menu.nodeIds?.length) {
      setResourceId(null)
      setParentId(useMapParent(nodes, types, useOrbatPicture.getState().parentId))
    }
  }, [menu, nodes, types])
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const typeName = (node) => typeOf(types, node)?.name || 'Node'
  const chosenParent = byId.get(parentId) || null
  const resource = byId.get(resourceId) || null
  const candidates = nodes.filter((node) => allowedChildren(types, typeOf(types, node)).length)
  const childTypes = chosenParent ? allowedChildren(types, typeOf(types, chosenParent)) : []
  const clustered = (menu?.nodeIds?.length || 0) > 1

  const beginAdd = (id, typeId) => {
    onAdd(id, typeId, menu.latitude, menu.longitude)
    closeMenu()
    setParentId(null)
    setResourceId(null)
  }

  return (
    <>
      <HoverCard hover={menu ? null : hover} nodes={nodes} types={types} />
      <Menu
        open={Boolean(menu) && !resourceId}
        onClose={() => { closeMenu(); setParentId(null) }}
        anchorReference="anchorPosition"
        anchorPosition={menu ? { top: menu.y, left: menu.x } : undefined}
      >
        {clustered ? <ListSubheader>{menu.nodeIds.length} at this place</ListSubheader> : null}
        {clustered ? menu.nodeIds.map((id) => {
          const node = byId.get(id)
          if (!node) return null
          return <MenuItem key={id} onClick={() => setResourceId(id)}>{node.name} · {typeName(node)}</MenuItem>
        }) : null}
        {!clustered && menu?.nodeIds?.length === 1 ? (
          <MenuItem onClick={() => setResourceId(menu.nodeIds[0])}>{byId.get(menu.nodeIds[0])?.name || 'This node'}</MenuItem>
        ) : null}
        {editable && !menu?.nodeIds?.length && chosenParent ? <ListSubheader>Add under {chosenParent.name} · {typeName(chosenParent)}</ListSubheader> : null}
        {editable && !menu?.nodeIds?.length && childTypes.map((type) => (
          <MenuItem key={type.id} onClick={() => beginAdd(chosenParent.id, type.id)}>{type.name}</MenuItem>
        ))}
        {editable && !menu?.nodeIds?.length ? <Divider /> : null}
        {editable && !menu?.nodeIds?.length ? <ListSubheader>Belongs to</ListSubheader> : null}
        {editable && !menu?.nodeIds?.length && candidates.map((node) => (
          <MenuItem key={node.id} selected={node.id === parentId} onClick={() => setParentId(node.id)}>{node.name} · {typeName(node)}</MenuItem>
        ))}
        {!editable && !clustered ? <MenuItem disabled>Read only</MenuItem> : null}
      </Menu>
      <Menu
        open={Boolean(resource)}
        onClose={() => { setResourceId(null); closeMenu() }}
        anchorReference="anchorPosition"
        anchorPosition={menu ? { top: menu.y, left: menu.x } : undefined}
      >
        <ListSubheader>{resource ? `${resource.name} · ${typeName(resource)}` : ''}</ListSubheader>
        {clustered ? <MenuItem onClick={() => setResourceId(null)}>All at this place</MenuItem> : null}
        {editable && resource?.parentId ? <MenuItem onClick={() => { onEdit(resource.id); setResourceId(null); closeMenu() }}>Edit</MenuItem> : null}
        {canAllotAir && typeOf(types, resource)?.code === AIRBASE_CODE ? (
          <MenuItem onClick={() => { onAllotAir?.(resource.id); setResourceId(null); closeMenu() }}>Allot air resources…</MenuItem>
        ) : null}
        {editable && chosenParentFor(resource, types) ? <ListSubheader>Add under this</ListSubheader> : null}
        {editable && resource && allowedChildren(types, typeOf(types, resource)).map((type) => (
          <MenuItem key={type.id} onClick={() => beginAdd(resource.id, type.id)}>{type.name}</MenuItem>
        ))}
        {canMark && resource && !marked.has(resource.id) ? <MenuItem onClick={() => { onMark(resource.id); setResourceId(null); closeMenu() }}>Mark as user</MenuItem> : null}
        {canMark && resource && marked.has(resource.id) ? <MenuItem onClick={() => { onUpdate(resource.id); setResourceId(null); closeMenu() }}>Update user</MenuItem> : null}
        {canHold && resource?.sourceNodeId ? (
          <MenuItem onClick={() => { onHold(resource.id); setResourceId(null); closeMenu() }}>
            {resource.participationHeld ? 'Allow user' : 'Deactivate user'}
          </MenuItem>
        ) : null}
        {editable && resource?.parentId ? <MenuItem onClick={() => { onDelete(resource.id); setResourceId(null); closeMenu() }}>Delete</MenuItem> : null}
        {!editable && !(canMark && resource && marked.has(resource.id)) && !(canHold && resource?.sourceNodeId) ? <MenuItem disabled>Read only</MenuItem> : null}
      </Menu>
    </>
  )
}

function chosenParentFor(node, types) {
  return node && allowedChildren(types, typeOf(types, node)).length
}

export function useMapParent(nodes, types, selectedId) {
  const selected = nodes.find((node) => node.id === selectedId)
  if (selected && allowedChildren(types, typeOf(types, selected)).length) return selected.id
  return nodes.find((node) => !node.parentId)?.id || null
}
