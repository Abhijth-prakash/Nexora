import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { AdminBanner } from "../../utils/apiTypes"
import { bannerImageAccept, BannerFormSchema } from "../../utils/validation"

interface BannerFormProps {
  banner: AdminBanner | null
  busy: boolean
  onCancel: () => void
  onSave: (form: FormData) => Promise<void>
}

const BannerForm = ({ banner, busy, onCancel, onSave }: BannerFormProps) => {
  const { register, setValue, setError, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(BannerFormSchema),
    defaultValues: { title: banner?.title ?? "", image: undefined },
  })
  const [preview, setPreview] = useState<string>()
  const [brokenSrc, setBrokenSrc] = useState<string>()

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const src = preview ?? banner?.image.url
  const submit = handleSubmit(async ({ title, image }) => {
    if (!banner && !image) {
      setError("image", { message: "Choose a banner image" })
      return
    }
    const form = new FormData()
    if (title !== banner?.title) form.set("title", title)
    if (image) form.set("image", image)
    if (![...form.keys()].length) {
      setError("root", { message: "Change the title or choose a replacement image" })
      return
    }
    await onSave(form)
  })

  return (
    <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block text-sm font-semibold">
          Title
          <input {...register("title")} maxLength={100} required aria-invalid={!!errors.title}
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-normal" />
        </label>
        {errors.title && <p role="alert" className="text-sm text-red-700">{errors.title.message}</p>}

        <label className="block text-sm font-semibold">
          {banner ? "Replace image" : "Image"}
          <input type="file" accept={bannerImageAccept} aria-invalid={!!errors.image}
            onChange={event => {
              const image = event.target.files?.[0]
              setValue("image", image, { shouldValidate: true })
              const valid = BannerFormSchema.shape.image.safeParse(image)
              setPreview(valid.success && valid.data ? URL.createObjectURL(valid.data) : undefined)
            }}
            className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal" />
        </label>
        <p className="text-xs text-gray-600">JPEG, PNG, GIF, WebP or AVIF. Maximum 5 MB.</p>
        {errors.image && <p role="alert" className="text-sm text-red-700">{errors.image.message}</p>}
        {src && (brokenSrc === src
          ? <p className="text-sm text-gray-600">Image preview unavailable.</p>
          : <img src={src} alt="Banner preview" onError={() => setBrokenSrc(src)}
              className="aspect-video w-full rounded-lg bg-gray-100 object-contain" />)}
      </fieldset>
      {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={onCancel} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
        <button disabled={busy} className="rounded-lg bg-[#ff624d] px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-60">
          {busy ? "Saving…" : "Save banner"}
        </button>
      </div>
    </form>
  )
}

export default BannerForm
