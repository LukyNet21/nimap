import { cn } from '#/lib/utils'
import { Tabs, TabsList, TabsTrigger } from './ui/tabs'
import type { ComponentProps, ReactNode } from 'react'

/**
 * Tabs whose choice the page keeps in its address. Picking the default tab
 * reports `undefined`, so the plain page keeps a plain address.
 */
export function RecordTabs<T extends string>({
  className,
  defaultTab,
  onTabChange,
  ...props
}: Omit<ComponentProps<typeof Tabs>, 'value' | 'onValueChange'> & {
  value: T
  defaultTab: T
  onTabChange: (tab: T | undefined) => void
}) {
  return (
    <Tabs
      className={cn('h-full min-h-0 gap-0', className)}
      onValueChange={(value) =>
        onTabChange(value === defaultTab ? undefined : (value as T))
      }
      {...props}
    />
  )
}

export function RecordTabsList({ children }: { children: ReactNode }) {
  return (
    <TabsList variant="line" className="h-10">
      {children}
    </TabsList>
  )
}

export function RecordTab({
  value,
  count,
  children,
}: {
  value: string
  count?: number
  children: ReactNode
}) {
  return (
    <TabsTrigger value={value} className="flex-none px-2">
      {children}
      {count !== undefined && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
    </TabsTrigger>
  )
}
