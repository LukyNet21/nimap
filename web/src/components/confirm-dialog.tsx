import {
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * The body of a destructive confirmation: a question, what it means, and a
 * cancel beside the action. It goes inside an `AlertDialog`, which owns the
 * open state and, where there is one, the trigger.
 */
export function ConfirmDialog({
  icon,
  title,
  description,
  confirm,
  pending,
  onConfirm,
}: {
  icon?: ReactNode
  title: ReactNode
  description: ReactNode
  confirm: ReactNode
  /** Disables both buttons while the action runs. */
  pending: boolean
  onConfirm: () => void
}) {
  const { t } = useTranslation('common')

  return (
    <AlertDialogContent size="sm">
      <AlertDialogHeader>
        {icon && <AlertDialogMedia>{icon}</AlertDialogMedia>}
        <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          {description}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel variant="outline" disabled={pending}>
          {t('actions.cancel')}
        </AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          disabled={pending}
          onClick={onConfirm}
        >
          {confirm}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  )
}
