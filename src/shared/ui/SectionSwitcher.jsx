import { useMemo, useState } from 'react'
import { Box, ButtonBase, Collapse, ListItemIcon, ListItemText, Menu, MenuItem, Typography } from '@mui/material'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined'
import { SECTION_ROUTE } from '../auth/access'
import { useSections } from '../../features/session/useSections'
import { titleCase } from '../lib/titleCase'

function groupByKicker(sections) {
  const groups = []
  let current = null
  sections.forEach((section) => {
    if (!current || current.kicker !== section.kicker) {
      current = { kicker: section.kicker, items: [] }
      groups.push(current)
    }
    current.items.push(section)
  })
  return groups
}

/**
 * Work-window title control: switch section groups and items while a form is open.
 * Dock-only sections (e.g. ORBAT) are listed too.
 */
export function SectionSwitcher({ currentId, title }) {
  const { sections, select } = useSections()
  const [anchor, setAnchor] = useState(null)
  const groups = useMemo(() => groupByKicker(sections), [sections])
  const [openKickers, setOpenKickers] = useState(() => new Set())

  const activeKicker = useMemo(() => {
    const match = sections.find((section) => section.id === currentId)
    return match?.kicker || title
  }, [sections, currentId, title])

  const openMenu = (event) => {
    event.stopPropagation()
    const match = sections.find((section) => section.id === currentId)
    setOpenKickers(match?.kicker ? new Set([match.kicker]) : new Set(groups.map((group) => group.kicker)))
    setAnchor(event.currentTarget)
  }

  const toggleKicker = (kicker) => {
    setOpenKickers((prev) => {
      const next = new Set(prev)
      if (next.has(kicker)) next.delete(kicker)
      else next.add(kicker)
      return next
    })
  }

  const choose = (id) => {
    select(id)
    setAnchor(null)
  }

  return (
    <>
      <ButtonBase
        id="work-window-title"
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        onClick={openMenu}
        onPointerDown={(event) => event.stopPropagation()}
        sx={{
          flex: '0 1 auto',
          maxWidth: '100%',
          width: 'fit-content',
          justifyContent: 'flex-start',
          gap: 0.5,
          px: 0.75,
          py: 0.25,
          borderRadius: 1,
          textAlign: 'left',
        }}
      >
        <Typography variant="subtitle2" noWrap sx={{ fontWeight: 600 }}>
          {titleCase(activeKicker || title)}
        </Typography>
        <ExpandMoreIcon fontSize="small" sx={{ color: 'text.secondary', flexShrink: 0 }} />
      </ButtonBase>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { minWidth: 220, maxHeight: 420 } } }}
      >
        {groups.map((group) => {
          const expanded = openKickers.has(group.kicker)
          return (
            <Box key={group.kicker}>
              <Box sx={{ px: 1, py: 0.25 }}>
              <Box
                role="button"
                tabIndex={0}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  toggleKicker(group.kicker)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    toggleKicker(group.kicker)
                  }
                }}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  width: 'fit-content',
                  maxWidth: '100%',
                  px: 0.75,
                  py: 0.5,
                  minHeight: 34,
                  borderRadius: 1,
                  cursor: 'pointer',
                  fontSize: 14,
                  lineHeight: '18px',
                  fontWeight: 600,
                  color: 'text.secondary',
                  '&:hover': { bgcolor: 'action.hover' },
                }}
              >
                <ListItemIcon sx={{ minWidth: 28, color: 'text.secondary' }}>
                  {expanded ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
                </ListItemIcon>
                {titleCase(group.kicker)}
              </Box>
              </Box>
              <Collapse in={expanded} timeout="auto" unmountOnExit>
                {group.items.map((section) => (
                  <MenuItem
                    key={section.id}
                    selected={section.id === currentId}
                    onClick={() => choose(section.id)}
                    sx={{ width: 'fit-content', maxWidth: 'calc(100% - 16px)', mx: 1, my: 0.25, pl: 1.5, borderRadius: 1, fontSize: 14, lineHeight: '18px', minHeight: 34 }}
                  >
                    <ListItemIcon sx={{ color: section.id === currentId ? 'primary.main' : 'text.secondary' }}>
                      {section.viewOnly
                        ? <VisibilityOutlinedIcon fontSize="small" />
                        : <EditOutlinedIcon fontSize="small" />}
                    </ListItemIcon>
                    <ListItemText
                      primary={titleCase(section.label)}
                      slotProps={{ primary: { sx: { fontSize: 14, lineHeight: '18px' } } }}
                    />
                    {!SECTION_ROUTE[section.id] ? (
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                        Dock
                      </Typography>
                    ) : null}
                  </MenuItem>
                ))}
              </Collapse>
            </Box>
          )
        })}
      </Menu>
    </>
  )
}
