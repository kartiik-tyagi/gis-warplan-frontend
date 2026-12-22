import { useSessionStore } from '../../features/session/useSessionStore'
import { useToastStore } from '../../features/feedback/useToastStore'
import { refreshSituation } from '../../features/situation/useSituation'
import { logger } from '../lib/logger'
import {
  openPlayingOrbatId,
  openStandardSideId,
  publishOrbatChanges,
  reloadOpenPlayingOrbat,
  reloadOpenStandardOrbat,
} from './documentRegistry'
import { useRealtimeStore } from './useRealtimeStore'

const SESSION_TYPES = new Set(['scenario.activated', 'scenario.deactivated', 'game.activated', 'game.deactivated', 'session.refreshed', 'map.catalog.changed'])
const ORBAT_TYPES = new Set([
  'playing-orbat.created',
  'playing-orbat.updated',
  'playing-orbat.finalized',
  'playing-orbat.reopened',
  'playing-orbat.deleted',
  'alliance.changed',
])
const TERMINAL_JOB = new Set(['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'])

function toast(event) {
  const body = event?.message || event?.type
  if (!body) return
  const who = event?.actor?.name
  const text = who && who !== 'system' ? `${who}: ${body}` : body
  useToastStore.getState().push(text, 'info')
}

export function handleRealtimeEvent(event) {
  if (!event || !event.type) return
  useRealtimeStore.getState().noteEvent()
  logger.info('realtime.event', { type: event.type })

  if (event.type === 'session.revoked') {
    toast(event)
    useSessionStore.getState().signOut()
    return
  }

  if (event.type === 'publish-job.updated') {
    useRealtimeStore.getState().applyPublish(event.entity || {})
    if (TERMINAL_JOB.has(event.entity?.status)) toast(event)
    return
  }

  const partial = Boolean(event.entity?.partial)
  if (!partial) toast(event)

  if (partial && (event.type === 'standard-orbat.updated' || event.type === 'playing-orbat.updated')) {
    publishOrbatChanges({
      kind: event.type === 'standard-orbat.updated' ? 'standard' : 'playing',
      id: event.entity?.id,
      sideId: event.entity?.sideId,
      version: event.entity?.version,
      changedNodes: event.entity?.changedNodes || [],
      removedIds: event.entity?.removedIds || [],
      airChanged: Boolean(event.entity?.airChanged),
      air: event.entity?.air,
      actorUserId: event.actor?.userId,
    })
    if (event.type === 'playing-orbat.updated') refreshSituation()
    return
  }

  if (SESSION_TYPES.has(event.type)) {
    useSessionStore.getState().refresh().catch(() => {})
  }

  if (event.type === 'situation.changed' || event.type === 'playing-orbat.finalized' || event.type === 'playing-orbat.reopened' || event.type === 'playing-orbat.deleted') {
    refreshSituation()
  }

  if (ORBAT_TYPES.has(event.type)) {
    const id = event.entity?.id
    if (!id || String(id) === openPlayingOrbatId() || event.type === 'playing-orbat.created' || event.type === 'alliance.changed' || event.type === 'playing-orbat.deleted') {
      reloadOpenPlayingOrbat()
    }
  }

  if (event.type === 'standard-orbat.updated') {
    const sideId = event.entity?.sideId
    if (!sideId || String(sideId) === openStandardSideId()) {
      reloadOpenStandardOrbat()
    }
  }
}
