import { uploadAsset } from '#/api/assets/assets'
import {
  getGetAssetPageUrl,
  getListFloorPlanVersionsQueryKey,
  useCreateFloorPlanVersion,
  useGetAssetPages,
} from '#/api/floor-plans/floor-plans'
import { FormActions } from '#/components/form/form-actions'
import { Panel } from '#/components/panel'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { toast } from '#/components/ui/toast'
import { can } from '#/lib/auth'
import { disposition } from '#/lib/upload'
import { cn } from '#/lib/utils'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createFileRoute,
  Link,
  redirect,
  useNavigate,
} from '@tanstack/react-router'
import { FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

const ACCEPT =
  'application/pdf,image/svg+xml,image/png,image/jpeg,image/webp,.pdf,.svg,.png,.jpg,.jpeg,.webp'

export const Route = createFileRoute(
  '/_authenticated/_floor/floors/$floorId_/plans/new',
)({
  beforeLoad: ({ context }) => {
    if (!can(context.queryClient, 'records:write')) {
      throw redirect({ to: '/buildings' })
    }
  },
  component: NewFloorPlan,
})

function NewFloorPlan() {
  const { t } = useTranslation(['floorPlans', 'common'])
  const { floorId } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const picker = useRef<HTMLInputElement>(null)

  const [source, setSource] = useState<{ id: string; name: string }>()
  const [page, setPage] = useState(1)
  const [description, setDescription] = useState('')

  const upload = useMutation({
    mutationFn: (file: File) =>
      uploadAsset(file, undefined, {
        headers: { 'Content-Disposition': disposition(file.name) },
      }),
  })
  const create = useCreateFloorPlanVersion()

  const { data: pagesData } = useGetAssetPages(source?.id ?? '', {
    query: { enabled: source !== undefined },
  })
  const pagesRes = source ? pagesData : undefined
  const pageCount = pagesRes?.status === 200 ? pagesRes.data.pageCount : 0
  const pagesError =
    pagesRes && pagesRes.status !== 200 ? pagesRes.data.detail : undefined

  async function handleFile(file: File) {
    try {
      const res = await upload.mutateAsync(file)

      if (res.status !== 201) {
        toast.add({
          type: 'error',
          title: t('new.couldNotUpload', { name: file.name }),
          description: res.data.detail ?? t('new.notUploaded'),
        })
        return
      }

      setSource({ id: res.data.id, name: file.name })
      setPage(1)
    } catch {
      toast.add({
        type: 'error',
        title: t('new.couldNotUpload', { name: file.name }),
        description: t('common:errors.requestFailed'),
      })
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!source) return

    try {
      const res = await create.mutateAsync({
        id: floorId,
        data: {
          sourceAssetId: source.id,
          page: pageCount > 1 ? page : undefined,
          description: description.trim() || undefined,
        },
      })

      if (res.status !== 201) {
        toast.add({
          type: 'error',
          title: t('new.couldNotCreate'),
          description: res.data.detail ?? t('new.notCreated'),
        })
        return
      }

      await queryClient.invalidateQueries({
        queryKey: getListFloorPlanVersionsQueryKey(floorId),
      })
      navigate({
        to: '/floors/$floorId/plans/$versionId',
        params: { floorId, versionId: res.data.id },
        replace: true,
      })
    } catch {
      toast.add({
        type: 'error',
        title: t('new.couldNotCreate'),
        description: t('common:errors.requestFailed'),
      })
    }
  }

  const backToFloor = (
    <Link to="/floors/$floorId" params={{ floorId }} search={{ tab: 'plan' }} />
  )

  return (
    <Panel
      title={t('new.title')}
      back={backToFloor}
      backLabel={t('backToFloor')}
    >
      <form
        id="new-floor-plan-form"
        onSubmit={handleSubmit}
        className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-6"
      >
        <FieldGroup>
          <Field>
            <FieldLabel>{t('new.file')}</FieldLabel>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={upload.isPending || create.isPending}
                onClick={() => picker.current?.click()}
              >
                <FileUp />
                {upload.isPending
                  ? t('new.uploading')
                  : source
                    ? t('new.replaceFile')
                    : t('new.chooseFile')}
              </Button>
              {source && (
                <span className="min-w-0 truncate text-sm">{source.name}</span>
              )}
            </div>
            <input
              ref={picker}
              type="file"
              accept={ACCEPT}
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) handleFile(file)
              }}
            />
            <FieldDescription>{t('new.fileHint')}</FieldDescription>
            {pagesError && (
              <p className="text-sm text-destructive">{pagesError}</p>
            )}
          </Field>

          {source && pageCount > 1 && (
            <Field>
              <FieldLabel>{t('new.page')}</FieldLabel>
              <FieldDescription>{t('new.pageHint')}</FieldDescription>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Array.from({ length: pageCount }, (_, index) => index + 1).map(
                  (number) => (
                    <button
                      key={number}
                      type="button"
                      aria-pressed={page === number}
                      onClick={() => setPage(number)}
                      className={cn(
                        'grid gap-1 rounded-lg border bg-card p-1.5 text-xs text-muted-foreground hover:bg-accent',
                        page === number &&
                          'border-primary ring-2 ring-primary/40 text-foreground',
                      )}
                    >
                      <img
                        src={getGetAssetPageUrl(source.id, number)}
                        alt=""
                        loading="lazy"
                        className="aspect-square w-full rounded bg-white object-contain"
                      />
                      {t('page', { page: number })}
                    </button>
                  ),
                )}
              </div>
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor="floor-plan-description">
              {t('fields.description')}
            </FieldLabel>
            <Input
              id="floor-plan-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t('new.descriptionPlaceholder')}
            />
          </Field>
        </FieldGroup>

        <FormActions
          formId="new-floor-plan-form"
          submit={t('new.submit')}
          submitting={t('new.submitting')}
          isSubmitting={create.isPending}
          disabled={!source || pageCount === 0 || upload.isPending}
          cancel={backToFloor}
        />
      </form>
    </Panel>
  )
}
