import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'

type FloorViewValue = {
  /** Whether the street map shows under the floor; hidden unless asked for. */
  basemap: boolean
  setBasemap: (shown: boolean) => void
  /** Bumped to ask the floor map to frame the floor again. */
  frameKey: number
  frame: () => void
}

const FloorViewContext = createContext<FloorViewValue | null>(null)

export function FloorViewProvider({ children }: { children: ReactNode }) {
  const [basemap, setBasemap] = useState(false)
  const [frameKey, setFrameKey] = useState(0)
  const frame = useCallback(() => setFrameKey((key) => key + 1), [])

  const value = useMemo(
    () => ({ basemap, setBasemap, frameKey, frame }),
    [basemap, frameKey, frame],
  )

  return (
    <FloorViewContext.Provider value={value}>
      {children}
    </FloorViewContext.Provider>
  )
}

export function useFloorView() {
  const context = useContext(FloorViewContext)

  if (!context) {
    throw new Error('useFloorView must be used inside FloorViewProvider')
  }

  return context
}
