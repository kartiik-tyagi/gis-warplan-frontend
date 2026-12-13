import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Avatar,
  Badge,
  Box,
  Divider,
  IconButton,
  InputBase,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  Typography,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined'
import CloseIcon from '@mui/icons-material/Close'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import SendIcon from '@mui/icons-material/Send'
import { useNavigate } from 'react-router-dom'
import { formatDateTime } from '../../shared/lib/formatDateTime'
import { scrollbarSx } from '../../shared/ui/scrollbar'
import {
  fetchMessengerMessages,
  fetchMessengerRoster,
  fetchMessengerThreads,
  markThreadRead,
  personById,
  sendMessengerMessage,
} from './mockApi'
import { DEMO_DOCK_BOTTOM } from './demoLayout'
import { useDemoUiStore } from './useDemoUiStore'

const DOCK_WIDTH = 300
const DOCK_HEIGHT = 360
const HEADER_HEIGHT = 40

const headerBtnSx = {
  width: 28,
  height: 28,
  p: 0.25,
  color: 'text.secondary',
  '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
}

const dockSx = {
  position: 'fixed',
  right: 12,
  bottom: DEMO_DOCK_BOTTOM,
  zIndex: 1450,
  width: DOCK_WIDTH,
  bgcolor: 'background.paper',
  color: 'text.primary',
  border: 1,
  borderColor: 'divider',
  borderBottomLeftRadius: 0,
  borderBottomRightRadius: 0,
  borderTopLeftRadius: 10,
  borderTopRightRadius: 10,
  boxShadow: '0 -2px 16px rgba(0,0,0,0.16)',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
}

function AvatarMark({ person, size = 32 }) {
  if (!person) return <Avatar sx={{ width: size, height: size, fontSize: size * 0.4 }} />
  return (
    <Badge
      overlap="circular"
      variant="dot"
      color={person.online ? 'success' : 'default'}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      sx={{
        '& .MuiBadge-badge': {
          border: '2px solid',
          borderColor: 'background.paper',
          width: 8,
          height: 8,
          minWidth: 8,
        },
      }}
    >
      <Avatar sx={{ width: size, height: size, bgcolor: person.avatarColor, fontSize: size * 0.4, fontWeight: 700 }}>
        {person.name.slice(0, 1)}
      </Avatar>
    </Badge>
  )
}

function formatClock(at) {
  return formatDateTime(at, '')
}

function DockHeader({ title, unread, onToggle, collapsed, onClose, onOpenFull, leading }) {
  return (
    <Box
      onClick={collapsed ? onToggle : undefined}
      sx={{
        height: HEADER_HEIGHT,
        minHeight: HEADER_HEIGHT,
        px: 1,
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        bgcolor: 'background.paper',
        borderBottom: collapsed ? 0 : '1px solid',
        borderColor: 'divider',
        cursor: collapsed ? 'pointer' : 'default',
        userSelect: 'none',
      }}
    >
      {leading || (
        <Box sx={{ width: 28, height: 28, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <Badge badgeContent={unread || null} color="error" sx={{ '& .MuiBadge-badge': { fontSize: 9, height: 14, minWidth: 14 } }}>
            <ChatBubbleOutlineIcon sx={{ fontSize: 18, color: 'primary.main' }} />
          </Badge>
        </Box>
      )}
      <Typography
        noWrap
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: 13,
          fontWeight: 700,
          lineHeight: '28px',
          color: 'text.primary',
        }}
      >
        {title}
      </Typography>
      {onOpenFull ? (
        <IconButton
          size="small"
          aria-label="Open full messenger"
          sx={headerBtnSx}
          onClick={(event) => {
            event.stopPropagation()
            onOpenFull()
          }}
        >
          <OpenInNewIcon sx={{ fontSize: 16 }} />
        </IconButton>
      ) : null}
      <IconButton
        size="small"
        aria-label={collapsed ? 'Expand messenger' : 'Minimize messenger'}
        sx={headerBtnSx}
        onClick={(event) => {
          event.stopPropagation()
          onToggle()
        }}
      >
        {collapsed ? <KeyboardArrowUpIcon sx={{ fontSize: 18 }} /> : <KeyboardArrowDownIcon sx={{ fontSize: 18 }} />}
      </IconButton>
      <IconButton
        size="small"
        aria-label="Close messenger"
        sx={headerBtnSx}
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
      >
        <CloseIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Box>
  )
}

export function MessengerWidget() {
  const navigate = useNavigate()
  const open = useDemoUiStore((state) => state.messengerOpen)
  const collapsed = useDemoUiStore((state) => state.messengerCollapsed)
  const chatId = useDemoUiStore((state) => state.messengerChatId)
  const openMessenger = useDemoUiStore((state) => state.openMessenger)
  const closeMessenger = useDemoUiStore((state) => state.closeMessenger)
  const setMessengerCollapsed = useDemoUiStore((state) => state.setMessengerCollapsed)
  const openMessengerChat = useDemoUiStore((state) => state.openMessengerChat)
  const closeMessengerChat = useDemoUiStore((state) => state.closeMessengerChat)

  const [roster, setRoster] = useState(null)
  const [threads, setThreads] = useState([])
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)

  const unreadTotal = useMemo(
    () => threads.reduce((sum, thread) => sum + (thread.unread || 0), 0),
    [threads],
  )

  const loadThreads = useCallback(async () => {
    const [nextRoster, nextThreads] = await Promise.all([fetchMessengerRoster(), fetchMessengerThreads()])
    setRoster(nextRoster)
    setThreads(nextThreads)
  }, [])

  useEffect(() => {
    let live = true
    loadThreads().catch(() => {
      if (live) setThreads([])
    })
    return () => {
      live = false
    }
  }, [loadThreads, open])

  useEffect(() => {
    if (!open || !chatId) {
      setMessages([])
      return undefined
    }
    let live = true
    fetchMessengerMessages(chatId)
      .then((rows) => {
        if (!live) return
        setMessages(rows)
        markThreadRead(chatId).then(loadThreads).catch(() => {})
      })
      .catch(() => {
        if (live) setMessages([])
      })
    return () => {
      live = false
    }
  }, [open, chatId, loadThreads])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, chatId, collapsed])

  const active = threads.find((thread) => thread.id === chatId)

  const send = async () => {
    const text = draft.trim()
    if (!text || !chatId || busy) return
    setBusy(true)
    try {
      const message = await sendMessengerMessage(chatId, text)
      setMessages((current) => [...current, message])
      setDraft('')
      await loadThreads()
    } finally {
      setBusy(false)
    }
  }

  // Closed: keep a slim reopen tab so Messaging can always be brought back.
  if (!open) {
    return (
      <Paper
        elevation={0}
        role="button"
        aria-label="Open messaging"
        onClick={openMessenger}
        sx={{
          ...dockSx,
          width: 'auto',
          minWidth: 132,
          height: HEADER_HEIGHT,
          px: 1.25,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 0.75,
          cursor: 'pointer',
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        <Badge badgeContent={unreadTotal || null} color="error" sx={{ '& .MuiBadge-badge': { fontSize: 9, height: 14, minWidth: 14 } }}>
          <ChatBubbleOutlineIcon sx={{ fontSize: 18, color: 'primary.main' }} />
        </Badge>
        <Typography sx={{ fontSize: 13, fontWeight: 700, lineHeight: 1, color: 'text.primary' }}>
          Messaging
        </Typography>
      </Paper>
    )
  }

  if (collapsed) {
    return (
      <Paper elevation={0} sx={{ ...dockSx, height: HEADER_HEIGHT }}>
        <DockHeader
          title="Messaging"
          unread={unreadTotal}
          collapsed
          onToggle={() => setMessengerCollapsed(false)}
          onClose={closeMessenger}
          onOpenFull={() => navigate('/demo/messenger')}
        />
      </Paper>
    )
  }

  if (chatId) {
    return (
      <Paper elevation={0} sx={{ ...dockSx, height: DOCK_HEIGHT }}>
        <DockHeader
          title={active?.title || 'Chat'}
          unread={0}
          collapsed={false}
          onToggle={() => setMessengerCollapsed(true)}
          onClose={closeMessenger}
          leading={
            <IconButton
              size="small"
              aria-label="Back to chats"
              sx={headerBtnSx}
              onClick={(event) => {
                event.stopPropagation()
                closeMessengerChat()
              }}
            >
              <ArrowBackIcon sx={{ fontSize: 18 }} />
            </IconButton>
          }
        />

        <Box sx={{ px: 1.25, py: 0.5, borderBottom: 1, borderColor: 'divider', bgcolor: 'action.hover', color: 'text.secondary' }}>
          <Typography variant="caption" noWrap sx={{ display: 'block', color: 'text.secondary' }}>
            {active?.people?.map((person) => person.name).join(', ') || 'Internal team'}
          </Typography>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', px: 1.25, py: 1, bgcolor: 'background.default', ...scrollbarSx }}>
          <Stack spacing={0.85}>
            {messages.map((message) => {
              const mine = message.senderId === roster?.me?.id || message.senderId === 'me'
              const person = personById(message.senderId, roster) || roster?.me
              return (
                <Stack key={message.id} direction="row" spacing={0.75} sx={{ alignItems: 'flex-end', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
                  {!mine ? <AvatarMark person={person} size={22} /> : null}
                  <Box
                    sx={{
                      maxWidth: '78%',
                      px: 1,
                      py: 0.65,
                      borderRadius: 1.5,
                      bgcolor: mine ? 'primary.main' : 'background.paper',
                      color: mine ? 'primary.contrastText' : 'text.primary',
                      border: mine ? 0 : '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    {!mine ? (
                      <Typography sx={{ display: 'block', fontWeight: 700, mb: 0.15, fontSize: 11, color: 'text.secondary' }}>
                        {person?.name}
                      </Typography>
                    ) : null}
                    <Typography sx={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.35, color: 'inherit' }}>
                      {message.text}
                    </Typography>
                    <Typography sx={{ display: 'block', mt: 0.2, opacity: 0.7, textAlign: 'right', fontSize: 10, color: 'inherit' }}>
                      {formatClock(message.at)}
                    </Typography>
                  </Box>
                </Stack>
              )
            })}
            {!messages.length ? (
              <Typography sx={{ textAlign: 'center', color: 'text.secondary', fontSize: 12, py: 2 }}>
                No messages yet.
              </Typography>
            ) : null}
            <div ref={endRef} />
          </Stack>
        </Box>

        <Divider />
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', px: 0.75, py: 0.6, bgcolor: 'background.paper' }}>
          <InputBase
            fullWidth
            placeholder="Write a message…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                send()
              }
            }}
            sx={{
              fontSize: 13,
              px: 1,
              py: 0.5,
              border: 1,
              borderColor: 'divider',
              borderRadius: 5,
              bgcolor: 'background.default',
              color: 'text.primary',
            }}
          />
          <IconButton color="primary" aria-label="Send" disabled={busy || !draft.trim()} onClick={send}>
            <SendIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Stack>
      </Paper>
    )
  }

  return (
    <Paper elevation={0} sx={{ ...dockSx, height: DOCK_HEIGHT }}>
      <DockHeader
        title="Messaging"
        unread={unreadTotal}
        collapsed={false}
        onToggle={() => setMessengerCollapsed(true)}
        onClose={closeMessenger}
        onOpenFull={() => navigate('/demo/messenger')}
      />

      <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', bgcolor: 'background.paper', ...scrollbarSx }}>
        <List dense disablePadding>
          {threads.map((thread) => (
            <ListItemButton
              key={thread.id}
              onClick={() => openMessengerChat(thread.id)}
              sx={{
                py: 1,
                px: 1.25,
                alignItems: 'center',
                borderBottom: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <ListItemAvatar sx={{ minWidth: 44 }}>
                <AvatarMark person={thread.people?.[0]} size={34} />
              </ListItemAvatar>
              <ListItemText
                primary={thread.title}
                secondary={thread.unread ? `${thread.unread} new · ${thread.subtitle}` : thread.subtitle}
                primaryTypographyProps={{
                  noWrap: true,
                  sx: { fontSize: 13, fontWeight: thread.unread ? 700 : 600, color: 'text.primary' },
                }}
                secondaryTypographyProps={{
                  noWrap: true,
                  sx: { fontSize: 11, color: thread.unread ? 'primary.main' : 'text.secondary' },
                }}
              />
            </ListItemButton>
          ))}
          {!threads.length ? (
            <Typography sx={{ p: 2, textAlign: 'center', color: 'text.secondary', fontSize: 13 }}>
              No conversations yet.
            </Typography>
          ) : null}
        </List>
      </Box>
    </Paper>
  )
}
