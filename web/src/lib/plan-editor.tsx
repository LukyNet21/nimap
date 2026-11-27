import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import type { LngLat, Placement, PlanSize } from '#/lib/floor-plan'

/**
 * A floor plan being placed: the panel owns the state and hands it here, and
 * the map draws it with its handles. While `onMapClick` is set, the next click
 * on the map goes there instead of opening whatever was clicked.
 */
export type PlanEditor = {
  versionId: string
  url: string
  size: PlanSize
  placement: Placement
  opacity: number
  /** Shown without handles: an archived version, or a reader without write access. */
  readOnly: boolean
  onChange: (placement: Placement) => void
  onMapClick?: (point: LngLat) => void
  marks: { point: LngLat; label: string; onPlan: boolean }[]
}

type SetPlanEditor = (editor: PlanEditor | undefined) => void

// Two contexts, so the panel that hands the editor over is not re-rendered by
// its own hand-over, which would hand it over again.
const PlanEditorContext = createContext<PlanEditor | undefined>(undefined)
const SetPlanEditorContext = createContext<SetPlanEditor | null>(null)

export function PlanEditorProvider({ children }: { children: ReactNode }) {
  const [editor, setEditor] = useState<PlanEditor | undefined>(undefined)

  return (
    <SetPlanEditorContext.Provider value={setEditor}>
      <PlanEditorContext.Provider value={editor}>
        {children}
      </PlanEditorContext.Provider>
    </SetPlanEditorContext.Provider>
  )
}

/** The plan being placed, for the map to draw. */
export function usePlanEditor() {
  return useContext(PlanEditorContext)
}

/** Hand the plan being placed to the map, or `undefined` to take it away. */
export function useSetPlanEditor() {
  const setEditor = useContext(SetPlanEditorContext)

  if (!setEditor) {
    throw new Error('useSetPlanEditor must be used inside PlanEditorProvider')
  }

  return setEditor
}
