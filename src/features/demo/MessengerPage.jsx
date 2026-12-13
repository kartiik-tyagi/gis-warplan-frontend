import { useCallback, useEffect, useRef, useState } from 'react'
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
  Stack,
  Typography,
} from '@mui/material'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined'
import SendIcon from '@mui/icons-material/Send'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { formatDateTime } from '../../shared/lib/formatDateTime'
import { LoadingState } from '../../shared/ui/LoadingState'
import { scrollbarSx } from '../../shared/ui/scrollbar'
import { IconAction } from '../../shared/ui/IconAction'
import {
  fetchMessengerMessages,
  fetchMessengerRoster,
  fetchMessengerThreads,
  markThreadRead,
  personById,
  sendMessengerMessage,
} from './mockApi'
import { useDemoUiStore } from './useDemoUiStore'

function AvatarMark({ person, size = 36 }) {
  if (!person) return <Avatar sx={{ width: size, height: size }} />
  return (
    <Badge
      overlap="circular"
      variant="dot"
      color={person.online ? 'success' : 'default'}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      sx={{ '& .MuiBadge-badge': { border: '2px solid', borderColor: 'background.paper' } }}
    >
      <Avatar sx={{ width: size, height: size, bgcolor: person.avatarColor, fontWeight: 700 }}>
        {person.name.slice(0, 1)}
      </Avatar>
    </Badge>
  )
}

function MessengerWorkspace() {
  const openMessenger = useDemoUiStore((state) => state.openMessenger)
  const [roster, setRoster] = useState(null)
  const [threads, setThreads] = useState(null)
  const [threadId, setThreadId] = useState(null)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)

  const loadThreads = useCallback(async () => {
    const [nextRoster, nextThreads] = await Promise.all([fetchMessengerRoster(), fetchMessengerThreads()])
    setRoster(nextRoster)
    setThreads(nextThreads)
    setThreadId((current) => current || nextThreads[0]?.id || null)
  }, [])

  useEffect(() => {
    let live = true
    loadThreads().catch(() => {
      if (live) setThreads([])
    })
    return () => {
      live = false
    }
  }, [loadThreads])

  useEffect(() => {
    if (!threadId) return undefined
    let live = true
    fetchMessengerMessages(threadId)
      .then((rows) => {
        if (!live) return
        setMessages(rows)
        markThreadRead(threadId).then(loadThreads).catch(() => {})
      })
      .catch(() => {
        if (live) setMessages([])
      })
    return () => {
      live = false
    }
  }, [threadId, loadThreads])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, threadId])

  if (!threads) return <LoadingState label="Opening messenger" />

  const active = threads.find((thread) => thread.id === threadId)

  const send = async () => {
    const text = draft.trim()
    if (!text || !threadId || busy) return
    setBusy(true)
    try {
      const message = await sendMessengerMessage(threadId, text)
      setMessages((current) => [...current, message])
      setDraft('')
      await loadThreads()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Box
      sx={{
        height: { xs: 520, md: 'min(620px, calc(100vh - 180px))' },
        minHeight: 480,
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: '260px 1fr' },
        gridTemplateRows: { xs: '200px 1fr', md: '1fr' },
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'background.paper',
        boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
      }}
    >
      <Box
        sx={{
          borderRight: { md: 1 },
          borderBottom: { xs: 1, md: 0 },
          borderColor: 'divider',
          overflow: 'auto',
          bgcolor: 'background.paper',
          minHeight: 0,
          ...scrollbarSx,
        }}
      >
        <Stack
          direction="row"
          sx={{
            alignItems: 'center',
            px: 1.5,
            height: 48,
            minHeight: 48,
            borderBottom: 1,
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
        >
          <Typography sx={{ flex: 1, fontWeight: 700, fontSize: 14, color: 'text.primary' }}>
            Chats
          </Typography>
          <IconAction
            label="Open popup"
            icon={<ChatBubbleOutlineIcon fontSize="small" />}
            onClick={openMessenger}
          />
        </Stack>
        <List disablePadding>
          {threads.map((thread) => (
            <ListItemButton
              key={thread.id}
              selected={thread.id === threadId}
              onClick={() => setThreadId(thread.id)}
              sx={{
                py: 1.25,
                borderBottom: '1px solid',
                borderColor: 'divider',
                '&.Mui-selected': { bgcolor: 'action.selected' },
              }}
            >
              <ListItemAvatar>
                <AvatarMark person={thread.people?.[0]} />
              </ListItemAvatar>
              <ListItemText
                primary={thread.title}
                secondary={thread.unread ? `${thread.unread} unread · ${thread.subtitle}` : thread.subtitle}
                primaryTypographyProps={{
                  noWrap: true,
                  sx: { fontWeight: 600, fontSize: 14, color: 'text.primary' },
                }}
                secondaryTypographyProps={{
                  noWrap: true,
                  sx: { fontSize: 12, color: thread.unread ? 'primary.main' : 'text.secondary' },
                }}
              />
            </ListItemButton>
          ))}
        </List>
      </Box>

      <Box sx={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.paper' }}>
        <Box sx={{ px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider', flexShrink: 0, bgcolor: 'background.paper' }}>
          <Typography sx={{ fontWeight: 700, fontSize: 16, color: 'text.primary' }}>
            {active?.title || 'Select a conversation'}
          </Typography>
          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
            {active?.people?.map((person) => `${person.name} (${person.role})`).join(' · ') || 'Mock internal team channel'}
          </Typography>
        </Box>

        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            px: 2,
            py: 1.5,
            bgcolor: 'background.default',
            ...scrollbarSx,
          }}
        >
          <Stack spacing={1.25}>
            {messages.map((message) => {
              const mine = message.senderId === roster?.me?.id || message.senderId === 'me'
              const person = personById(message.senderId, roster) || roster?.me
              return (
                <Stack key={message.id} direction="row" spacing={1} sx={{ alignItems: 'flex-end', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
                  {!mine ? <AvatarMark person={person} size={32} /> : null}
                  <Box
                    sx={{
                      maxWidth: '72%',
                      px: 1.5,
                      py: 1,
                      borderRadius: 2,
                      bgcolor: mine ? 'primary.main' : 'background.paper',
                      color: mine ? 'primary.contrastText' : 'text.primary',
                      border: mine ? 0 : '1px solid',
                      borderColor: 'divider',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
                    }}
                  >
                    {!mine ? (
                      <Typography sx={{ fontWeight: 700, display: 'block', mb: 0.25, fontSize: 12, color: 'text.secondary' }}>
                        {person?.name}
                      </Typography>
                    ) : null}
                    <Typography sx={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.45, color: 'inherit' }}>
                      {message.text}
                    </Typography>
                    <Typography sx={{ display: 'block', mt: 0.5, opacity: 0.75, textAlign: 'right', fontSize: 11, color: 'inherit' }}>
                      {formatDateTime(message.at)}
                    </Typography>
                  </Box>
                </Stack>
              )
            })}
            {!messages.length ? (
              <Typography sx={{ textAlign: 'center', color: 'text.secondary', py: 4, fontSize: 14 }}>
                Select a chat to read messages.
              </Typography>
            ) : null}
            <div ref={endRef} />
          </Stack>
        </Box>

        <Divider />
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 1.5, py: 1, flexShrink: 0, bgcolor: 'background.paper' }}>
          <InputBase
            fullWidth
            placeholder="Message the internal team…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                send()
              }
            }}
            sx={{
              px: 1.25,
              py: 0.85,
              border: 1,
              borderColor: 'divider',
              borderRadius: 2,
              bgcolor: 'background.default',
              color: 'text.primary',
              fontSize: 14,
            }}
          />
          <IconButton color="primary" aria-label="Send" disabled={busy || !draft.trim()} onClick={send}>
            <SendIcon />
          </IconButton>
        </Stack>
      </Box>
    </Box>
  )
}

export function MessengerPage() {
  return (
    <ExerciseLayout>
      <MessengerWorkspace />
    </ExerciseLayout>
  )
}
