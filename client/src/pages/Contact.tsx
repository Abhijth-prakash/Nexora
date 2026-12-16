import axios from "axios"
import { Mail } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "react-toastify"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { UserProfile } from "../redux/features/userSlice"
import { ContactApi } from "../utils/api"
import { ContactSchema, concernTypes, type ContactFormData } from "../utils/Validation"

const support = "nexorastorekerala@gmail.com"
const confirmation = "Thank you for contacting Nexora. Our support team will review your concern."
const field = "mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-neutral-900 focus-visible:outline-2 focus-visible:outline-[#c1583c]"

export default function Contact() {
  const dispatch = useAppDispatch()
  const { user, isStale } = useAppSelector(state => state.userData)
  const pending = useRef(false)
  const [sending, setSending] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState("")
  const { register, handleSubmit, getFieldState, setValue, reset, formState: { errors, isSubmitting } } =
    useForm<ContactFormData>({
      resolver: zodResolver(ContactSchema),
      defaultValues: { username: user?.name ?? "", email: user?.email ?? "", concernType: "", message: "" },
    })

  useEffect(() => {
    if (isStale) void dispatch(UserProfile())
  }, [dispatch, isStale])

  useEffect(() => {
    if (!getFieldState("username").isDirty) setValue("username", user?.name ?? "")
    if (!getFieldState("email").isDirty) setValue("email", user?.email ?? "")
  }, [user, getFieldState, setValue])

  async function submit(concern: ContactFormData) {
    if (pending.current) return
    pending.current = true
    setSending(true)
    setFailure("")
    setSubmitted(false)
    try {
      await ContactApi.submit(concern)
      reset({ username: user?.name ?? "", email: user?.email ?? "", concernType: "", message: "" })
      setSubmitted(true)
      toast.success("Concern submitted")
    } catch (error) {
      setFailure(axios.isAxiosError(error)
        ? error.response?.data?.error?.message ?? "We couldn’t send your concern. Please try again."
        : "We couldn’t send your concern. Please try again.")
    } finally {
      pending.current = false
      setSending(false)
    }
  }

  const error = (name: keyof ContactFormData) => errors[name] && (
    <p id={`contact-${name}-error`} className="mt-1 text-sm text-red-700">{errors[name]?.message}</p>
  )
  const accessibility = (name: keyof ContactFormData) => ({
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `contact-${name}-error` : undefined,
  })

  return (
    <main className="bg-stone-50 text-neutral-900">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-14 md:py-20">
        <section>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Contact Us</h1>
          <p className="mt-4 max-w-md leading-relaxed text-stone-600">Have a question about your account, a product, or an order? Send a message to Nexora support.</p>
          <div className="mt-7 flex items-start gap-3">
            <Mail className="mt-1 size-5 shrink-0 text-[#c1583c]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">Customer support</p>
              <a className="break-all text-sm text-[#9a412b] underline underline-offset-4" href={`mailto:${support}`}>{support}</a>
            </div>
          </div>
        </section>
        <form noValidate onSubmit={event => void handleSubmit(submit)(event)} className="min-w-0 space-y-4 rounded-2xl border border-stone-200 bg-white p-5 sm:p-8">
          <div>
            <label className="font-medium" htmlFor="contact-name">Full name</label>
            <input id="contact-name" autoComplete="name" className={field} {...accessibility("username")} {...register("username")} />
            {error("username")}
          </div>
          <div>
            <label className="font-medium" htmlFor="contact-email">Email address</label>
            <input id="contact-email" type="email" autoComplete="email" className={field} {...accessibility("email")} {...register("email")} />
            {error("email")}
          </div>
          <div>
            <label className="font-medium" htmlFor="contact-type">Concern type</label>
            <select id="contact-type" className={field} {...accessibility("concernType")} {...register("concernType")}>
              <option value="">Choose a concern type</option>
              {concernTypes.map(type => <option key={type}>{type}</option>)}
            </select>
            {error("concernType")}
          </div>
          <div>
            <label className="font-medium" htmlFor="contact-message">Concern or message</label>
            <textarea id="contact-message" rows={5} className={field} {...accessibility("message")} {...register("message")} />
            {error("message")}
          </div>
          {failure && <p role="alert" className="text-sm text-red-700">{failure}</p>}
          {submitted && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{confirmation}</p>}
          <button type="submit" disabled={isSubmitting || sending} className="w-full rounded-full bg-neutral-900 px-6 py-3 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-50 sm:w-auto">
            {isSubmitting || sending ? "Submitting…" : "Submit concern"}
          </button>
        </form>
      </div>
    </main>
  )
}
