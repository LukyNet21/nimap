import type { RoomTypeRef } from '#/api/model'
import { cn } from '#/lib/utils'
import {
  ArrowUpDown,
  Briefcase,
  Car,
  ChevronsUpDown,
  ConciergeBell,
  DoorOpen,
  Factory,
  FlaskConical,
  Footprints,
  MoveHorizontal,
  Package,
  Presentation,
  Server,
  Shirt,
  Toilet,
  Trees,
  Users,
  UtensilsCrossed,
  Wrench,
  Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * The icons the seeded room types name, keyed the way the database stores
 * them, for the same reason as the device type icons: a fixed set, bundled
 * statically.
 */
const icons: Record<string, LucideIcon> = {
  briefcase: Briefcase,
  users: Users,
  presentation: Presentation,
  'move-horizontal': MoveHorizontal,
  footprints: Footprints,
  toilet: Toilet,
  'utensils-crossed': UtensilsCrossed,
  'concierge-bell': ConciergeBell,
  package: Package,
  server: Server,
  wrench: Wrench,
  zap: Zap,
  shirt: Shirt,
  factory: Factory,
  'flask-conical': FlaskConical,
  car: Car,
  'arrow-up-down': ArrowUpDown,
  'chevrons-up-down': ChevronsUpDown,
  trees: Trees,
}

/**
 * A room type's name in the interface language. The seeded types are
 * translated by code; one the translations do not know yet keeps the name the
 * database gives it.
 */
export function useRoomTypeLabel() {
  const { t } = useTranslation('rooms')

  return useCallback(
    (type: Pick<RoomTypeRef, 'code' | 'name'>) =>
      t(`types.${type.code}` as 'types.office', { defaultValue: type.name }),
    [t],
  )
}

/** A room's type icon, or a plain door for a room without a type. */
export function RoomTypeIcon({
  type,
  className,
}: {
  type: Pick<RoomTypeRef, 'code' | 'name' | 'icon'> | undefined
  className?: string
}) {
  const label = useRoomTypeLabel()
  const Icon = (type && icons[type.icon]) ?? DoorOpen

  return (
    <Icon
      role="img"
      aria-label={type ? label(type) : undefined}
      aria-hidden={type ? undefined : true}
      className={cn('size-4 shrink-0 text-muted-foreground', className)}
    />
  )
}
