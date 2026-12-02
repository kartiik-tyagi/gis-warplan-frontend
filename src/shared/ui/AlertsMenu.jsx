import { useMemo, useState } from 'react'
import {
  Badge,
  Box,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Menu,
  Typography,
} from '@mui/material'
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined'
import { formatDateTime } from '../lib/formatDateTime'

const INITIAL_ALERTS = [
  {
    id: 'al1',
    title: 'CAP track deviation',
    body: 'Air cell reports track drift east of corridor B.',
    at: Date.now() - 6 * 60_000,
    unread: true,
  },
  {
    id: 'al2',
    title: 'Dry-run checkpoint',
    body: 'Simulator reached H+3 event marker.',
    at: Date.now() - 18 * 60_000,
    unread: true,
  },
  {
    id: 'al3',
    title: 'Exercise Control update',
    body: 'New status update posted in Exercise Control.',
    at: Date.now() - 40 * 60_000,
    unread: false,
  },
]

/** Alerts icon and popup menu displayed next to the TopBar avatar. */
export function AlertsMenu() {
  const [anchor, setAnchor] = useState(null)
  const [alerts, setAlerts] = useState(INITIAL_ALERTS)

  const unread = useMemo(() => alerts.filter((item) => item.unread).length, [alerts])

  const open = (event) => setAnchor(event.currentTarget)

  const close = () => {
    setAnchor(null)
    setAlerts((current) => current.map((item) => ({ ...item, unread: false })))
  }

  return (
    <>
      <IconButton aria-label="Alerts" onClick={open} sx={{ width: 40, height: 40 }}>
        <Badge
          badgeContent={unread || null}
          color="error"
          sx={{ '& .MuiBadge-badge': { fontSize: 9, height: 14, minWidth: 14 } }}
        >
          <NotificationsActiveOutlinedIcon fontSize="small" />
        </Badge>
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 320, maxHeight: 380 } } }}
      >
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="subtitle2">Alerts</Typography>
          <Typography variant="caption" color="text.secondary">
            Recent notifications
          </Typography>
        </Box>
        <Divider />
        <List dense disablePadding>
          {alerts.map((alert) => (
            <ListItem key={alert.id} alignItems="flex-start" sx={{ px: 2, py: 1, borderBottom: 1, borderColor: 'divider' }}>
              <ListItemText
                primary={
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: alert.unread ? 700 : 600 }}
                    noWrap
                  >
                    {alert.title}
                  </Typography>
                }
                secondary={
                  <>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {alert.body}
                    </Typography>
                    <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.25 }}>
                      {formatDateTime(alert.at)}
                    </Typography>
                  </>
                }
              />
            </ListItem>
          ))}
          {!alerts.length ? (
            <Box sx={{ px: 2, py: 2 }}>
              <Typography variant="body2" color="text.secondary">
                No alerts.
              </Typography>
            </Box>
          ) : null}
        </List>
      </Menu>
    </>
  )
}
