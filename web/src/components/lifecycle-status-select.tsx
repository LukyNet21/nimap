import {
  LifecycleBadge,
  lifecycleStatusStyles,
} from '#/components/lifecycle-badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useLifecycleStatusOptions } from '#/lib/lifecycle'
import type { LifecycleStatus } from '#/lib/lifecycle'
import { cn } from '#/lib/utils'

/**
 * How each status looks: `trigger` is what it does under the pointer, plus
 * anything the select trigger would otherwise paint over the badge (its
 * dark-mode background, for one); `dot` marks it in the open list.
 */
const styles: Record<LifecycleStatus, { trigger: string; dot: string }> = {
  planned: {
    trigger: 'hover:bg-sky-500/15 dark:hover:bg-sky-400/15',
    dot: 'bg-sky-500',
  },
  active: {
    trigger: 'hover:bg-emerald-500/15 dark:hover:bg-emerald-400/15',
    dot: 'bg-emerald-500',
  },
  decommissioned: {
    trigger: 'hover:bg-amber-500/20 dark:hover:bg-amber-400/15',
    dot: 'bg-amber-500',
  },
  archived: {
    trigger: 'hover:bg-muted/70 dark:bg-muted dark:hover:bg-muted/70',
    dot: 'bg-muted-foreground',
  },
}

/**
 * A record's lifecycle status, changed in place. It looks like the badge the
 * lists show, so it reads as the record's state first and a control second.
 * Someone who can't change it gets the plain badge.
 */
export function LifecycleStatusSelect({
  value,
  onValueChange,
  readOnly = false,
  disabled = false,
  'aria-label': ariaLabel,
}: {
  value: LifecycleStatus
  onValueChange: (status: LifecycleStatus) => void
  readOnly?: boolean
  disabled?: boolean
  'aria-label': string
}) {
  const options = useLifecycleStatusOptions()

  if (readOnly) return <LifecycleBadge status={value} />

  return (
    <Select
      items={Object.fromEntries(options)}
      value={value}
      onValueChange={(next) => onValueChange(next as LifecycleStatus)}
      disabled={disabled}
    >
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        className={cn(
          'gap-1 border-transparent py-0 pr-1 pl-1.5 text-xs font-medium data-[size=sm]:h-6 data-[size=sm]:rounded-md',
          '[&_svg]:size-3.5 [&_svg]:text-current [&_svg]:opacity-60',
          lifecycleStatusStyles[value],
          styles[value].trigger,
        )}
      >
        <span
          aria-hidden
          className="size-1.5 shrink-0 rounded-full bg-current opacity-70"
        />
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {options.map(([option, label]) => (
          <SelectItem key={option} value={option}>
            <span
              aria-hidden
              className={cn(
                'size-1.5 shrink-0 self-center rounded-full',
                styles[option].dot,
              )}
            />
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
