import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  ALL_LIFECYCLE_STATUSES,
  useLifecycleStatusOptions,
} from '#/lib/lifecycle'
import type { LifecycleStatus } from '#/lib/lifecycle'
import { ListFilter } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/**
 * Which lifecycle statuses a listing shows. Filters server-side wherever it is
 * used: decommissioned and archived records are left out of the response until
 * they are asked for, so this is the only way to see them.
 */
export function StatusFilter({
  value,
  onChange,
}: {
  value: LifecycleStatus[]
  onChange: (statuses: LifecycleStatus[]) => void
}) {
  const { t } = useTranslation()
  const lifecycleStatusOptions = useLifecycleStatusOptions()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('lifecycle.filter')}
        render={<Button variant="outline" />}
      >
        <ListFilter />
        {t('lifecycle.label')}
        <span className="text-muted-foreground">{value.length}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {lifecycleStatusOptions.map(([status, label]) => {
          const checked = value.includes(status)

          return (
            <DropdownMenuCheckboxItem
              key={status}
              checked={checked}
              // Something has to stay shown: an empty filter would send the API
              // no statuses at all, and it would answer with its own default.
              disabled={checked && value.length === 1}
              onCheckedChange={(next) =>
                onChange(
                  ALL_LIFECYCLE_STATUSES.filter((item) =>
                    item === status ? next : value.includes(item),
                  ),
                )
              }
            >
              {label}
            </DropdownMenuCheckboxItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
