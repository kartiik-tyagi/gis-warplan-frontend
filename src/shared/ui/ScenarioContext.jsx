import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatDateTime } from '../lib/formatDateTime'
import {
  Alert,
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material'
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined'
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined'
import CloseIcon from '@mui/icons-material/Close'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { useSessionStore } from '../../features/session/useSessionStore'
import { ChakravyuIcon, DiceIcon } from './exerciseIcons'
import { IconPreview } from './IconPicker'
import { SearchSelect } from './SearchSelect'
import { IconAction } from './IconAction'
import { loadMoonPhases, moonPhaseOf } from '../api/moonPhases'

function Mark({ label, children }) {
  return (
    <Tooltip title={label}>
      <Box component="span" sx={{ display: 'inline-flex', color: 'text.secondary', flexShrink: 0 }} aria-hidden>
        {children}
      </Box>
    </Tooltip>
  )
}

function Fact({ label, icon, children, grow = false, compact = false }) {
  // Dropdown fields share the row; read-only labels only take the text they need.
  const flex = compact || !grow
    ? '0 1 auto'
    : { xs: '1 1 100%', lg: '1 1 0' }
  return (
    <Box
      sx={{
        minWidth: 0,
        flex,
        maxWidth: '100%',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
      }}
    >
      <Mark label={label}>{icon}</Mark>
      {children}
    </Box>
  )
}

/** Bar field that fills its share of the row and shrinks with the screen. */
function barField() {
  return {
    flex: '1 1 auto',
    minWidth: 0,
    width: 'auto',
    maxWidth: '100%',
    '& .MuiFormControl-root, & .MuiOutlinedInput-root': { width: '100%' },
    '& .MuiOutlinedInput-root': {
      height: 40,
      minHeight: 40,
      pl: 1,
      pr: '56px !important',
      fontSize: 15,
      bgcolor: 'background.paper',
    },
    '& .MuiOutlinedInput-input, & .MuiAutocomplete-input': {
      py: '0 !important',
      minWidth: '0 !important',
      textOverflow: 'ellipsis',
      fontSize: 15,
      lineHeight: '20px',
      fontWeight: 700,
    },
    '& .MuiAutocomplete-endAdornment': { right: 4 },
  }
}

export function ScenarioContext() {
  const navigate = useNavigate()
  const session = useSessionStore((state) => state.session)
  const changeScenario = useSessionStore((state) => state.changeScenario)
  const changeGame = useSessionStore((state) => state.changeGame)
  const refresh = useSessionStore((state) => state.refresh)
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [phases, setPhases] = useState([])

  useEffect(() => {
    let live = true
    loadMoonPhases()
      .then((rows) => {
        if (live) setPhases(rows)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!session) return undefined
    let live = true
    refresh().catch(() => {
      if (!live) return
    })
    return () => {
      live = false
    }
  }, [refresh, session?.profile?.id])

  if (!session) return null

  const scenarios = session.scenarios || []
  const games = (session.games || []).filter(
    (item) => !session.activeScenarioId || item.scenarioId === session.activeScenarioId,
  )
  const scenario = scenarios.find((item) => item.id === session.activeScenarioId)
  const game = games.find((item) => item.id === session.activeGame.id) || session.activeGame
  const moonPhase = moonPhaseOf(phases, game?.moonphases)
  function askScenario(id) {
    if (busy) return
    if (!id) {
      if (!session.activeScenarioId) return
      setError('')
      setPending({
        kind: 'scenario',
        id: '',
        name: 'No active scenario',
        from: scenario?.name || 'the current scenario',
        clearing: true,
      })
      return
    }
    if (id === session.activeScenarioId) return
    const next = scenarios.find((item) => item.id === id)
    if (!next) return
    setError('')
    setPending({ kind: 'scenario', id, name: next.name, from: scenario?.name || 'none' })
  }

  function askGame(id) {
    if (busy) return
    if (!id) {
      if (!session.activeGame?.id) return
      setError('')
      setPending({
        kind: 'game',
        id: '',
        name: 'No active game',
        from: game?.name || 'the current game',
        clearing: true,
      })
      return
    }
    if (!id || id === session.activeGame.id) return
    const next = games.find((item) => item.id === id)
    if (!next || !next.open) return
    setError('')
    setPending({ kind: 'game', id, name: next.name, from: game?.name || 'the current game' })
  }

  function close() {
    if (busy) return
    setPending(null)
    setError('')
  }

  async function confirm() {
    if (!pending) return
    setBusy(true)
    setError('')
    try {
      if (pending.kind === 'scenario') await changeScenario(pending.id)
      else await changeGame(pending.id)
      setPending(null)
    } catch (failure) {
      setError(failure?.message || 'The change could not be made.')
    } finally {
      setBusy(false)
    }
  }

  const selecting = session.canSelectScenario || session.canSelectGame

  return (
    <>
      <Stack
        direction="row"
        spacing={1.5}
        useFlexGap
        sx={{
          alignItems: 'center',
          flexWrap: { xs: 'wrap', lg: 'nowrap' },
          minWidth: 0,
          width: selecting ? '100%' : 'auto',
          maxWidth: '100%',
          overflow: 'hidden',
        }}
      >
        {session.canSelectScenario ? (
          <Fact grow label="Scenario" icon={<ChakravyuIcon fontSize="small" />}>
            <SearchSelect
              size="small"
              hiddenLabel
              aria-label="Scenario"
              clearLabel="No active scenario"
              fullWidth={false}
              placeholder=""
              options={scenarios}
              value={session.activeScenarioId || ''}
              disabled={busy}
              onChange={askScenario}
              getOptionLabel={(item) => `${item.name}${item.active || item.id === session.activeScenarioId ? ' · active' : ''}`}
              getOptionValue={(item) => item.id}
              action={{ label: 'New Scenario', onSelect: () => navigate('/exercise/scenarios/new') }}
              optionSx={{ fontSize: 15, fontWeight: 700 }}
              sx={barField()}
            />
          </Fact>
        ) : (
          <Fact compact label="Scenario" icon={<ChakravyuIcon fontSize="small" />}>
            <Typography noWrap sx={{ fontSize: 15, lineHeight: '20px', fontWeight: 700 }} color={scenario?.name ? 'text.primary' : 'text.secondary'}>
              {scenario?.name || 'None active'}
            </Typography>
          </Fact>
        )}
        {session.canSelectGame ? (
          <Fact grow label="Game" icon={<DiceIcon fontSize="small" />}>
            <SearchSelect
              size="small"
              hiddenLabel
              aria-label="Game"
              clearLabel={session.activeScenarioId ? 'No active game' : undefined}
              fullWidth={false}
              placeholder={session.activeScenarioId ? '' : 'Select a scenario first'}
              options={session.activeScenarioId ? games : []}
              value={session.activeScenarioId && session.activeGame.id && games.some((item) => item.id === session.activeGame.id) ? session.activeGame.id : ''}
              disabled={busy || !session.activeScenarioId}
              onChange={askGame}
              isOptionDisabled={(item) => item.open === false}
              getOptionLabel={(item) => `${item.open === false ? `${item.name} · Closed` : item.name}${item.active || item.id === session.activeGame.id ? ' · active' : ''}`}
              getOptionValue={(item) => item.id}
              action={session.activeScenarioId ? { label: 'New Game', onSelect: () => navigate(`/exercise/games/new?scenarioId=${session.activeScenarioId}`) } : undefined}
              optionSx={{ fontSize: 15, fontWeight: 700 }}
              sx={barField()}
            />
          </Fact>
        ) : (
          <Fact compact label="Game" icon={<DiceIcon fontSize="small" />}>
            <Typography noWrap sx={{ fontSize: 15, lineHeight: '20px', fontWeight: 700 }} color={session.activeGame.name ? 'text.primary' : 'text.secondary'}>
              {session.activeGame.name || 'None active'}
            </Typography>
          </Fact>
        )}
        {game?.dateTime || game?.moonphases ? (
          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flex: '0 1 auto', minWidth: 0, maxWidth: '100%' }}>
            {game?.dateTime ? (
              <Fact compact label="Game Time" icon={<AccessTimeOutlinedIcon fontSize="small" />}>
                <Typography noWrap sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>
                  {formatDateTime(game.dateTime)}
                </Typography>
              </Fact>
            ) : null}
            {moonPhase?.icon ? (
              <Tooltip title={moonPhase.label}>
                <Box component="span" sx={{ display: 'inline-flex', flexShrink: 0 }}>
                  <IconPreview path={moonPhase.icon} size={32} alt={moonPhase.label} />
                </Box>
              </Tooltip>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
      <Dialog open={Boolean(pending)} onClose={close} fullWidth maxWidth="xs">
        <DialogTitle>
          {pending?.clearing
            ? pending?.kind === 'game'
              ? 'Clear the active game'
              : 'Clear the active scenario'
            : pending?.kind === 'game'
              ? 'Activate game'
              : 'Activate scenario'}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.primary">
            {pending?.clearing && pending?.kind === 'scenario'
              ? 'Clear the active scenario and game? The exercise will have no open scenario until you choose one again.'
              : pending?.clearing && pending?.kind === 'game'
                ? 'Clear the active game? The scenario stays active until you choose a game again.'
                : pending
                  ? `Set ${pending.kind} to ${pending.name}? This becomes the open exercise.`
                  : ''}
          </Typography>
          {error ? (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <IconAction label="Cancel" icon={<CloseIcon fontSize="small" />} onClick={close} disabled={busy} />
          <IconAction
            label={busy ? 'Working…' : pending?.clearing ? 'Clear' : 'Activate'}
            icon={pending?.clearing ? <BlockOutlinedIcon fontSize="small" /> : <PlayArrowIcon fontSize="small" />}
            onClick={confirm}
            disabled={busy || !pending}
            variant="contained"
          />
        </DialogActions>
      </Dialog>
    </>
  )
}
