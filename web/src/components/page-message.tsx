import { Button } from '#/components/ui/button'
import { cn } from '#/lib/utils'
import { Link } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * A whole page that only says what went wrong, with a way out: in place of a
 * route that does not exist or failed to render.
 */
function PageMessage({
  title,
  description,
  className,
  children,
}: {
  title: string
  description: string
  className?: string
  children: ReactNode
}) {
  return (
    <main
      className={cn(
        'grid w-full place-items-center bg-background p-6 text-foreground',
        className,
      )}
    >
      <div className="grid max-w-sm gap-3 text-center">
        <h1 className="text-lg font-medium">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        <div className="flex justify-center gap-2">{children}</div>
      </div>
    </main>
  )
}

export function NotFoundPage() {
  const { t } = useTranslation()

  return (
    // An address that matches no route only ever reaches the root, so this
    // fills the window rather than a panel.
    <PageMessage
      title={t('notFound.title')}
      description={t('notFound.page')}
      className="min-h-svh"
    >
      <Button render={<Link to="/" />} nativeButton={false}>
        {t('notFound.home')}
      </Button>
    </PageMessage>
  )
}

export function ErrorPage({ error }: ErrorComponentProps) {
  const { t } = useTranslation()

  console.error(error)

  return (
    // A route that fails inside a layout keeps the layout around this.
    <PageMessage
      title={t('crash.title')}
      description={t('crash.description')}
      className="h-full min-h-64"
    >
      <Button onClick={() => window.location.reload()}>
        {t('crash.reload')}
      </Button>
      <Button variant="outline" render={<a href="/" />} nativeButton={false}>
        {t('notFound.home')}
      </Button>
    </PageMessage>
  )
}
