import { Client } from '@stomp/stompjs'
import SockJS from 'sockjs-client'
import { getToken } from '../api/tokenStore'
import { logger } from '../lib/logger'
import { handleRealtimeEvent } from './realtimeHandlers'
import { useRealtimeStore } from './useRealtimeStore'
import { sockJsUrl } from './wsUrl'

let client = null

function parseBody(body) {
  try {
    return JSON.parse(body)
  } catch {
    return null
  }
}

export function connectRealtime() {
  const token = getToken()
  if (!token) {
    disconnectRealtime()
    return
  }
  if (client?.active) return

  disconnectRealtime()
  const url = sockJsUrl()
  const separator = url.includes('?') ? '&' : '?'
  useRealtimeStore.getState().setStatus('connecting')

  client = new Client({
    webSocketFactory: () => new SockJS(`${url}${separator}access_token=${encodeURIComponent(token)}`),
    connectHeaders: { Authorization: `Bearer ${token}` },
    reconnectDelay: 4000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect: () => {
      useRealtimeStore.getState().setStatus('connected')
      logger.info('realtime.connected', { url })
      client.subscribe('/user/queue/events', (message) => {
        handleRealtimeEvent(parseBody(message.body))
      })
    },
    onStompError: (frame) => {
      logger.warn('realtime.stomp_error', { message: frame?.headers?.message || frame?.body })
      useRealtimeStore.getState().setStatus('offline')
    },
    onWebSocketClose: () => {
      useRealtimeStore.getState().setStatus('offline')
    },
    onDisconnect: () => {
      useRealtimeStore.getState().setStatus('offline')
    },
  })
  client.activate()
}

export function disconnectRealtime() {
  if (!client) {
    useRealtimeStore.getState().setStatus('offline')
    return
  }
  try {
    client.deactivate()
  } catch (error) {
    logger.warn('realtime.disconnect_failed', { message: error?.message })
  }
  client = null
  useRealtimeStore.getState().setStatus('offline')
}
