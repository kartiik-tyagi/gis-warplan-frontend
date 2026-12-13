import { useEffect } from 'react'
import { useSessionStore } from '../../features/session/useSessionStore'
import { connectRealtime, disconnectRealtime } from './realtimeClient'

/** Keeps the STOMP session aligned with sign-in. Mount once under SessionGate. */
export function useRealtime() {
  const ready = useSessionStore((state) => state.ready)
  const signedIn = useSessionStore((state) => Boolean(state.session))

  useEffect(() => {
    if (!ready) return undefined
    if (signedIn) connectRealtime()
    else disconnectRealtime()
    return () => disconnectRealtime()
  }, [ready, signedIn])
}
