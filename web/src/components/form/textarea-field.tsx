import type { ComponentProps } from 'react'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Textarea } from '#/components/ui/textarea'
import type { StringField } from '#/components/form/text-field'

/**
 * TextField for longer text: a labelled textarea bound to a form field, which
 * grows with its content and shows its error once the field has been touched.
 */
export function TextareaField({
  field,
  label,
  hideLabel = false,
  ...textarea
}: Omit<
  ComponentProps<typeof Textarea>,
  'id' | 'name' | 'value' | 'onBlur' | 'onChange' | 'aria-invalid'
> & {
  field: StringField
  label: string
  /**
   * Keeps the label for screen readers only, for a textarea that is the whole
   * of a section already headed with the same word.
   */
  hideLabel?: boolean
}) {
  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid

  return (
    <Field data-invalid={isInvalid} className="relative">
      <FieldLabel
        htmlFor={field.name}
        className={hideLabel ? 'sr-only' : undefined}
      >
        {label}
      </FieldLabel>
      <Textarea
        id={field.name}
        name={field.name}
        value={field.state.value}
        onBlur={field.handleBlur}
        onChange={(event) => field.handleChange(event.target.value)}
        aria-invalid={isInvalid}
        {...textarea}
      />
      {isInvalid && <FieldError errors={field.state.meta.errors} />}
    </Field>
  )
}
