import { trimmedText } from '#/lib/utils'
import { CreateFloorBody } from '#/api/endpoints/floors/floors.zod'
import type { CreateFloorRequestStatus, FloorResponse } from '#/api/model'
import { DetailGrid } from '#/components/detail-list'
import { FormActions } from '#/components/form/form-actions'
import { NumberField } from '#/components/form/number-field'
import { StatusField } from '#/components/form/status-field'
import { TextField } from '#/components/form/text-field'
import { FormSection } from '#/components/form-section'
import { FieldDescription } from '#/components/ui/field'
import i18n from '#/lib/i18n'
import { wholeNumberSchema } from '#/lib/whole-number'
import { useForm } from '@tanstack/react-form'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import * as zod from 'zod'

export type FloorFormValues = {
  name: string
  number: number | undefined
  /** Kept as typed, so "3,5" and "3.5" both work; read with `parseElevation`. */
  elevation: string
  status: CreateFloorRequestStatus
}

export const emptyFloorValues: FloorFormValues = {
  name: '',
  number: undefined,
  elevation: '',
  status: 'active',
}

export function floorToValues(floor: FloorResponse): FloorFormValues {
  return {
    name: floor.name,
    number: floor.number,
    elevation:
      floor.elevation === undefined
        ? ''
        : floor.elevation.toLocaleString(i18n.language, {
            useGrouping: false,
            maximumFractionDigits: 3,
          }),
    status: floor.status,
  }
}

/** Metres as typed, with a comma or a dot; undefined for empty, NaN for text. */
export function parseElevation(text: string): number | undefined {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return undefined

  return /^-?\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : Number.NaN
}

const floorNumber = wholeNumberSchema({ min: -32768, max: 32767 }).refine(
  (value) => value !== undefined,
  { error: () => i18n.t('floors:form.numberRequired') },
)

const elevation = zod
  .string()
  .refine((text) => !Number.isNaN(parseElevation(text)), {
    error: () => i18n.t('floors:form.elevationInvalid'),
  })

/**
 * The floor form, shared by create and edit. A floor has nothing on the map of
 * its own: it takes its place from the building, so this is plain fields.
 */
export function FloorForm({
  formId,
  defaultValues,
  mode,
  autoFocus = false,
  submit,
  submitting,
  cancel,
  onSubmit,
}: {
  formId: string
  defaultValues: FloorFormValues
  /** `create` also asks for the status, which edit changes from the detail. */
  mode: 'create' | 'edit'
  autoFocus?: boolean
  submit: string
  submitting: string
  cancel: ReactElement
  onSubmit: (values: FloorFormValues) => Promise<void>
}) {
  const { t } = useTranslation('floors')

  const form = useForm({
    defaultValues,
    onSubmit: ({ value }) => onSubmit(value),
  })

  return (
    <>
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault()
          form.handleSubmit()
        }}
      >
        <DetailGrid>
          <FormSection title={t('form.floor')}>
            <form.Field
              name="name"
              validators={{ onChange: trimmedText(CreateFloorBody.shape.name) }}
              children={(field) => (
                <TextField
                  field={field}
                  label={t('fields.name')}
                  placeholder={t('form.namePlaceholder')}
                  autoComplete="off"
                  autoFocus={autoFocus}
                />
              )}
            />
            <form.Field
              name="number"
              validators={{ onChange: floorNumber, onSubmit: floorNumber }}
              children={(field) => (
                <div className="grid gap-1">
                  <NumberField
                    field={field}
                    label={t('fields.number')}
                    placeholder="0"
                    autoComplete="off"
                  />
                  <FieldDescription>{t('form.numberHint')}</FieldDescription>
                </div>
              )}
            />
            <form.Field
              name="elevation"
              validators={{ onChange: elevation }}
              children={(field) => (
                <TextField
                  field={field}
                  label={t('fields.elevation')}
                  description={t('form.elevationHint')}
                  inputMode="decimal"
                  placeholder="0"
                  autoComplete="off"
                />
              )}
            />
            {mode === 'create' && (
              <form.Field
                name="status"
                children={(field) => <StatusField field={field} />}
              />
            )}
          </FormSection>
        </DetailGrid>
      </form>

      <form.Subscribe
        selector={(state) => [state.canSubmit, state.isSubmitting] as const}
        children={([canSubmit, isSubmitting]) => (
          <FormActions
            formId={formId}
            submit={submit}
            submitting={submitting}
            isSubmitting={isSubmitting}
            disabled={!canSubmit}
            cancel={cancel}
          />
        )}
      />
    </>
  )
}
