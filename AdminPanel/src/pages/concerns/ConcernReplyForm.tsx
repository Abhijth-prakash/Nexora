import { zodResolver } from "@hookform/resolvers/zod"
import { isAxiosError } from "axios"
import { Mail, Send } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { toast } from "react-toastify"
import { ConcernApi } from "../../utils/api"
import type { ConcernDetail } from "../../utils/apiTypes"
import { ConcernReplySchema, type ConcernReplyInput } from "../../utils/validation"

const field = "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-orange-600"

export default function ConcernReplyForm({ concern, onCancel, onSending, onSent }: {
  concern: ConcernDetail
  onCancel: () => void
  onSending: (value: boolean) => void
  onSent: () => void
}) {
  const pending = useRef(false)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState("")
  const { register, handleSubmit, setFocus, control, formState: { errors } } = useForm<ConcernReplyInput>({
    resolver: zodResolver(ConcernReplySchema),
    defaultValues: {
      email: concern.email,
      subject: `Nexora Support – ${concern.concernType}`,
      message: "",
    },
  })
  const message = useWatch({ control, name: "message" })

  useEffect(() => { setFocus("subject") }, [setFocus])

  async function send(reply: ConcernReplyInput) {
    if (pending.current) return
    pending.current = true
    onSending(true)
    setSending(true)
    setFailure("")
    try {
      await ConcernApi.reply(concern._id, reply)
    } catch (error) {
      setFailure(isAxiosError(error) && error.response?.status !== 503
        ? error.response?.data?.error?.message ?? "Couldn’t send the reply. Please try again."
        : "Email is temporarily unavailable. Your reply is still here. Please try again.")
      return
    } finally {
      pending.current = false
      onSending(false)
      setSending(false)
    }
    toast.success("Reply accepted for sending")
    onSent()
  }

  return (
    <form noValidate onSubmit={event => void handleSubmit(send)(event)} aria-busy={sending}>
      <div className="flex items-center gap-3 border-b border-slate-100 p-5 sm:px-6">
        <div className="rounded-xl bg-orange-50 p-3 text-orange-700"><Mail aria-hidden="true" className="size-5" /></div>
        <h2 id="concern-details-title" className="text-xl font-bold text-slate-900">Reply to concern</h2>
      </div>
      <div className="space-y-4 p-5 sm:p-6">
        <div className="rounded-xl bg-slate-50 p-4 text-sm">
          <p className="font-semibold text-slate-900">Original concern from {concern.username}</p>
          <p className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-slate-700">{concern.message}</p>
        </div>
        <div>
          <label htmlFor="reply-to" className="text-sm font-medium">To</label>
          <input id="reply-to" type="email" readOnly className={`${field} bg-slate-50`} aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "reply-to-error" : undefined} {...register("email")} />
          {errors.email && <p id="reply-to-error" className="mt-1 text-sm text-red-700">{errors.email.message}</p>}
        </div>
        <div>
          <label htmlFor="reply-subject" className="text-sm font-medium">Subject</label>
          <input id="reply-subject" maxLength={150} readOnly={sending} className={field} aria-invalid={Boolean(errors.subject)}
            aria-describedby={errors.subject ? "reply-subject-error" : undefined} {...register("subject")} />
          {errors.subject && <p id="reply-subject-error" className="mt-1 text-sm text-red-700">{errors.subject.message}</p>}
        </div>
        <div>
          <label htmlFor="reply-message" className="text-sm font-medium">Reply message</label>
          <textarea id="reply-message" rows={7} maxLength={3000} readOnly={sending} className={field}
            aria-invalid={Boolean(errors.message)} aria-describedby={errors.message ? "reply-count reply-message-error" : "reply-count"}
            {...register("message")} />
          <p id="reply-count" className="text-right text-xs text-slate-600">{message.length} / 3000 characters</p>
          {errors.message && <p id="reply-message-error" className="mt-1 text-sm text-red-700">{errors.message.message}</p>}
        </div>
        {failure && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{failure}</p>}
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:px-6">
        <button type="button" onClick={onCancel} disabled={sending} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Cancel</button>
        <button type="submit" disabled={sending} className="inline-flex items-center gap-2 rounded-xl bg-orange-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-800 disabled:opacity-50">
          <Send aria-hidden="true" className="size-4" /> {sending ? "Sending…" : "Send Reply"}
        </button>
      </div>
    </form>
  )
}
