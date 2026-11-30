import { AppSidebarNav, MapPanel } from '#/components/app-sidebar'
import { FloorMap } from '#/components/floor/floor-map'
import { DevicePlacementProvider } from '#/components/floor/device-placement'
import { FloorViewProvider } from '#/components/floor/floor-view'
import { Button } from '#/components/ui/button'
import { SidebarInset } from '#/components/ui/sidebar'
import { MapProvider } from '#/lib/map'
import { PlanEditorProvider } from '#/lib/plan-editor'
import { cn } from '#/lib/utils'
import { createFileRoute, Outlet } from '@tanstack/react-router'
import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

export const Route = createFileRoute('/_authenticated/_floor')({
  component: RouteComponent,
})

/**
 * A floor on a page of its own: the floor map fills the page and the panel
 * beside it holds the floor, its rooms and its plans.
 */
function RouteComponent() {
  const { t } = useTranslation('map')
  const [panelOpen, setPanelOpen] = useState(true)

  return (
    <MapProvider>
      <PlanEditorProvider>
        <FloorViewProvider>
          <DevicePlacementProvider>
            <AppSidebarNav />

            <SidebarInset>
              <FloorMap />
              <Button
                variant="outline"
                size="icon"
                aria-label={panelOpen ? t('panel.collapse') : t('panel.expand')}
                onClick={() => setPanelOpen((open) => !open)}
                className={cn(
                  'absolute top-2.5 right-12 z-30 bg-background shadow-sm dark:bg-background',
                  panelOpen && 'max-md:hidden',
                )}
              >
                {panelOpen ? <PanelRightOpen /> : <PanelRightClose />}
              </Button>
            </SidebarInset>
            <MapPanel open={panelOpen} onClose={() => setPanelOpen(false)}>
              <Outlet />
            </MapPanel>
          </DevicePlacementProvider>
        </FloorViewProvider>
      </PlanEditorProvider>
    </MapProvider>
  )
}
