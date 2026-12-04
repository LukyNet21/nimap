import { CreateRoomBody } from '#/api/endpoints/rooms/rooms.zod'
import type {
  CreateRoomRequestStatus,
  MultiPolygon,
  RoomResponse,
} from '#/api/model'
import { useListRoomTypes } from '#/api/room-types/room-types'
import { DetailGrid } from '#/components/detail-list'
import { AreaField } from '#/components/form/area-field'
import { FormActions } from '#/components/form/form-actions'
import { SelectField } from '#/components/form/select-field'
import { StatusField } from '#/components/form/status-field'
import { TextField } from '#/components/form/text-field'
import { TextareaField } from '#/components/form/textarea-field'
import { FormSection } from '#/components/form-section'
import { RoomTypeIcon, useRoomTypeLabel } from '#/components/room-type-icon'
import { useWorldMap } from '#/lib/map'
import { optional, trimmedText } from '#/lib/utils'
import { useForm } from '@tanstack/react-form'
import { useEffect } from 'react'
import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

export type RoomFormValues = {
  name: string
  number: string
  /** "" for a room without a type. */
  roomTypeId: string
  department: string
  description: string
  notes: string
  status: CreateRoomRequestStatus
  outline: MultiPolygon | undefined
}

export const emptyRoomValues: RoomFormValues = {
  name: '',
  number: '',
  roomTypeId: '',
  department: '',
  description: '',
  notes: '',
  status: 'active',
  outline: undefined,
}

export function roomToValues(room: RoomResponse): RoomFormValues {
  return {
    name: room.name,
    number: room.number ?? '',
    roomTypeId: room.roomType?.id ?? '',
    department: room.department ?? '',
    description: room.description ?? '',
    notes: room.notes ?? '',
    status: room.status,
    outline: room.outline,
  }
}

/**
 * The optional text fields as the API takes them. A field left empty, or
 * holding only spaces, is left out: the API refuses one that is present but
 * blank.
 */
export function roomFieldsToRequest(value: RoomFormValues) {
  const text = (field: string) => (field.trim() === '' ? undefined : field)

  return {
    name: value.name.trim(),
    number: text(value.number),
    roomTypeId: optional(value.roomTypeId),
    department: text(value.department),
    description: text(value.description),
    notes: text(value.notes),
    outline: value.outline,
  }
}

/**
 * The room form, shared by create and edit. The outline is optional: a room
 * can be listed on its floor long before anybody draws it, so drawing on the
 * map is something to start, not a requirement. What the map starts with is the
 * page's to seed.
 */
export function RoomForm({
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
  defaultValues: RoomFormValues
  /** `create` also asks for the status, which edit changes from the detail. */
  mode: 'create' | 'edit'
  autoFocus?: boolean
  submit: string
  submitting: string
  cancel: ReactElement
  onSubmit: (values: RoomFormValues) => Promise<void>
}) {
  const { t } = useTranslation('rooms')
  const roomTypeLabel = useRoomTypeLabel()
  const { drawPolygon, cancelDrawing, polygon, isDrawing } = useWorldMap()
  const { data: roomTypesData } = useListRoomTypes()
  const roomTypes = roomTypesData?.status === 200 ? roomTypesData.data : []

  const form = useForm({
    defaultValues,
    onSubmit: ({ value }) => onSubmit(value),
  })

  useEffect(() => {
    form.setFieldValue('outline', polygon)
  }, [form, polygon])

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
          <FormSection title={t('form.room')}>
            <form.Field
              name="name"
              validators={{ onChange: trimmedText(CreateRoomBody.shape.name) }}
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
              children={(field) => (
                <TextField
                  field={field}
                  label={t('fields.number')}
                  placeholder={t('form.numberPlaceholder')}
                  autoComplete="off"
                />
              )}
            />
            <form.Field
              name="roomTypeId"
              children={(field) => (
                <SelectField
                  field={field}
                  label={t('fields.type')}
                  emptyLabel={t('form.noType')}
                  allowEmpty
                  options={roomTypes.map((type) => ({
                    value: type.id,
                    label: roomTypeLabel(type),
                    icon: <RoomTypeIcon type={type} />,
                  }))}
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

          <FormSection title={t('form.map')}>
            <AreaField
              label={t('form.outline')}
              polygon={polygon}
              isDrawing={isDrawing}
              onDraw={() => drawPolygon()}
              onStop={cancelDrawing}
            />
          </FormSection>

          <FormSection title={t('fields.description')}>
            <form.Field
              name="department"
              children={(field) => (
                <TextField
                  field={field}
                  label={t('fields.department')}
                  placeholder={t('form.departmentPlaceholder')}
                  autoComplete="off"
                />
              )}
            />
            <form.Field
              name="description"
              children={(field) => (
                <TextareaField
                  field={field}
                  label={t('fields.description')}
                  placeholder={t('form.descriptionPlaceholder')}
                  rows={2}
                />
              )}
            />
          </FormSection>

          <FormSection title={t('fields.notes')}>
            <form.Field
              name="notes"
              children={(field) => (
                <TextareaField
                  field={field}
                  label={t('fields.notes')}
                  hideLabel
                  placeholder={t('form.notesPlaceholder')}
                  rows={3}
                />
              )}
            />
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
