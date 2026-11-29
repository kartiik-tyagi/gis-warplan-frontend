import { MessengerWidget } from './MessengerWidget'
import { SimulatorSeekbar } from './SimulatorSeekbar'
import { useDemoUiStore } from './useDemoUiStore'

/** Floating demo widgets mounted over the workspace when Demo UI is enabled. */
export function DemoChrome() {
  const enabled = useDemoUiStore((state) => state.enabled)
  if (!enabled) return null
  return (
    <>
      <SimulatorSeekbar />
      <MessengerWidget />
    </>
  )
}
