import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Divider,
  IconButton,
  Paper,
  Stack,
  Typography,
} from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined'
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess'
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore'
import { EmptyState } from '../../shared/ui/EmptyState'
import { IconAction } from '../../shared/ui/IconAction'
import { LoadingState } from '../../shared/ui/LoadingState'
import { SearchSelect } from '../../shared/ui/SearchSelect'
import * as api from './orbatApi'
import { indexNodes, nodesOf } from './orbatDoc'

function TreeNodeRow({ node, index, typesById, expandedNodes, onToggleNode, depth = 0 }) {
  const kids = index.children.get(node.id) || []
  const hasKids = kids.length > 0
  const isOpen = expandedNodes.has(node.id)
  const type = typesById.get(String(node.nodeTypeId))

  return (
    <Box>
      <Stack
        direction="row"
        alignItems="center"
        spacing={0.5}
        onClick={hasKids ? () => onToggleNode(node.id) : undefined}
        sx={{
          py: 0.55,
          px: 0.75,
          borderRadius: 1,
          cursor: hasKids ? 'pointer' : 'default',
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        <Box sx={{ width: 22, height: 22, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          {hasKids ? (
            isOpen ? <ExpandMoreIcon sx={{ fontSize: 16, color: 'text.secondary' }} /> : <ChevronRightIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
          ) : (
            <Box sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: 'text.disabled' }} />
          )}
        </Box>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={0.75} alignItems="center" useFlexGap flexWrap="wrap">
            <Typography
              variant="body2"
              sx={{ fontWeight: depth === 0 ? 700 : 500, lineHeight: 1.3 }}
              noWrap
            >
              {node.name}
            </Typography>
            {type?.name ? (
              <Chip
                size="small"
                label={type.name}
                variant="outlined"
                sx={{ height: 18, fontSize: 10, fontWeight: 600, '& .MuiChip-label': { px: 0.65 } }}
              />
            ) : null}
            {hasKids ? (
              <Typography variant="caption" color="text.disabled">
                ({kids.length})
              </Typography>
            ) : null}
          </Stack>
          {node.code || node.location_name ? (
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', lineHeight: 1.25 }}>
              {[node.code, node.location_name].filter(Boolean).join(' · ')}
            </Typography>
          ) : null}
        </Box>
      </Stack>

      {hasKids ? (
        <Collapse in={isOpen} unmountOnExit>
          <Box
            sx={{
              ml: 1.75,
              pl: 1.25,
              borderLeft: 1,
              borderColor: 'divider',
            }}
          >
            {kids.map((child) => (
              <TreeNodeRow
                key={child.id}
                node={child}
                index={index}
                typesById={typesById}
                expandedNodes={expandedNodes}
                onToggleNode={onToggleNode}
                depth={depth + 1}
              />
            ))}
          </Box>
        </Collapse>
      ) : null}
    </Box>
  )
}

function SideOrbatCard({ entry, typesById, open, onToggleSide }) {
  const { side, orbat, nodes } = entry
  const index = useMemo(() => indexNodes(nodes), [nodes])
  const [expandedNodes, setExpandedNodes] = useState(() => new Set())

  const toggleNode = useCallback((id) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const expandAllNodes = (event) => {
    event.stopPropagation()
    setExpandedNodes(new Set(nodes.map((n) => n.id)))
    if (!open) onToggleSide()
  }

  const collapseAllNodes = (event) => {
    event.stopPropagation()
    setExpandedNodes(new Set())
  }

  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: 1.5,
        overflow: 'hidden',
        borderLeft: 4,
        borderLeftColor: side.colour || 'primary.main',
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        onClick={onToggleSide}
        sx={{
          px: 1.25,
          py: 1,
          cursor: 'pointer',
          bgcolor: open ? 'action.selected' : 'background.paper',
          '&:hover': { bgcolor: 'action.hover' },
          userSelect: 'none',
        }}
      >
        <IconButton size="small" aria-label={open ? 'Collapse side' : 'Expand side'} sx={{ p: 0.25 }}>
          {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
        </IconButton>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.25 }} noWrap>
            {side.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
            {orbat?.name || 'Standard ORBAT'}
          </Typography>
        </Box>
        <Chip size="small" label={`${nodes.length} nodes`} variant="outlined" sx={{ height: 20, fontSize: 11 }} />
        {orbat?.version != null ? (
          <Chip size="small" label={`v${orbat.version}`} sx={{ height: 20, fontSize: 11 }} />
        ) : null}
      </Stack>

      <Collapse in={open} unmountOnExit>
        <Divider />
        <Stack direction="row" spacing={0.5} justifyContent="flex-end" sx={{ px: 1.25, pt: 0.75 }}>
          <Button
            size="small"
            startIcon={<UnfoldMoreIcon sx={{ fontSize: 14 }} />}
            onClick={expandAllNodes}
            sx={{ textTransform: 'none', fontSize: 11, py: 0.25 }}
          >
            Expand tree
          </Button>
          <Button
            size="small"
            startIcon={<UnfoldLessIcon sx={{ fontSize: 14 }} />}
            onClick={collapseAllNodes}
            sx={{ textTransform: 'none', fontSize: 11, py: 0.25 }}
          >
            Collapse tree
          </Button>
        </Stack>
        <Box sx={{ px: 1, pb: 1, pt: 0.25 }}>
          {index.roots.length ? (
            index.roots.map((root) => (
              <TreeNodeRow
                key={root.id}
                node={root}
                index={index}
                typesById={typesById}
                expandedNodes={expandedNodes}
                onToggleNode={toggleNode}
              />
            ))
          ) : (
            <Typography variant="caption" color="text.secondary" sx={{ px: 1, py: 1, display: 'block' }}>
              No nodes in this ORBAT yet.
            </Typography>
          )}
        </Box>
      </Collapse>
    </Paper>
  )
}

/** Clean, read-only multi-side ORBAT tree viewer. All sides start collapsed by default. */
export function OrbatViewPanel() {
  const [entries, setEntries] = useState([])
  const [types, setTypes] = useState([])
  const [selectedSideIds, setSelectedSideIds] = useState([])
  const [openSides, setOpenSides] = useState(() => new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [sidesRows, typeRows] = await Promise.all([api.listSides(), api.listNodeTypes()])
      const sideList = (sidesRows || []).filter((side) => side.kind === 'country' || !side.kind)
      const orbats = await Promise.all(
        sideList.map(async (side) => {
          const orbat = await api.getStandardOrbat(side.id).catch(() => null)
          return orbat ? { side, orbat, nodes: nodesOf(orbat.orbatJson) } : null
        }),
      )
      const created = orbats.filter(Boolean)
      setEntries(created)
      setTypes(typeRows || [])
      setSelectedSideIds((prev) => {
        const valid = prev.filter((id) => created.some((item) => String(item.side.id) === String(id)))
        return valid.length ? valid : created.map((item) => String(item.side.id))
      })
    } catch (err) {
      setError(err?.message || 'Could not load ORBATs.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const typesById = useMemo(
    () => new Map(types.map((type) => [String(type.id), type])),
    [types],
  )

  const sideOptions = useMemo(
    () => entries.map((item) => ({ id: String(item.side.id), name: item.side.name })),
    [entries],
  )

  const visibleEntries = useMemo(() => {
    if (!selectedSideIds.length) return []
    const wanted = new Set(selectedSideIds.map(String))
    return entries.filter((item) => wanted.has(String(item.side.id)))
  }, [entries, selectedSideIds])

  const toggleSide = (sideId) => {
    setOpenSides((prev) => {
      const next = new Set(prev)
      if (next.has(sideId)) next.delete(sideId)
      else next.add(sideId)
      return next
    })
  }

  if (loading && !entries.length) return <LoadingState label="Loading ORBATs" />

  return (
    <Stack spacing={1.5}>
      {error ? (
        <Alert
          severity="error"
          action={<IconAction label="Retry" icon={<RefreshOutlinedIcon fontSize="small" />} onClick={load} />}
        >
          {error}
        </Alert>
      ) : null}

      <Stack direction="row" spacing={1} alignItems="center">
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <SearchSelect
            multiple
            size="small"
            label="Sides"
            placeholder="Select sides to view…"
            options={sideOptions}
            value={selectedSideIds}
            onChange={setSelectedSideIds}
            getOptionLabel={(item) => item.name}
            getOptionValue={(item) => item.id}
            noOptionsText="No ORBATs created yet"
          />
        </Box>
        <IconAction label="Refresh" icon={<RefreshOutlinedIcon fontSize="small" />} onClick={load} disabled={loading} />
      </Stack>

      {visibleEntries.length ? (
        <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center">
          <Typography variant="caption" color="text.secondary">
            Showing {visibleEntries.length} of {entries.length} sides
          </Typography>
          <Stack direction="row" spacing={0.5}>
            <Button
              size="small"
              onClick={() => setOpenSides(new Set(visibleEntries.map((item) => String(item.side.id))))}
              sx={{ textTransform: 'none', fontSize: 11, py: 0.25 }}
            >
              Expand all
            </Button>
            <Button
              size="small"
              onClick={() => setOpenSides(new Set())}
              sx={{ textTransform: 'none', fontSize: 11, py: 0.25 }}
            >
              Collapse all
            </Button>
          </Stack>
        </Stack>
      ) : null}

      {!entries.length && !loading ? (
        <EmptyState
          title="No ORBATs created yet"
          message="Create a Standard ORBAT for a side to view it here."
        />
      ) : !visibleEntries.length ? (
        <EmptyState
          title="No sides selected"
          message="Choose one or more sides from the dropdown above to view their ORBATs."
        />
      ) : (
        <Stack spacing={1}>
          {visibleEntries.map((entry) => {
            const key = String(entry.side.id)
            return (
              <SideOrbatCard
                key={key}
                entry={entry}
                typesById={typesById}
                open={openSides.has(key)}
                onToggleSide={() => toggleSide(key)}
              />
            )
          })}
        </Stack>
      )}
    </Stack>
  )
}
