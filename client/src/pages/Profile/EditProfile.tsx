import axios from "axios"
import { toast } from "react-toastify"
import { BASE_URL } from "../../config"
import { AUTH_Api } from "../../utils/api"
import { expireSession, announceSession } from "../../utils/customerSession"
import { DetailSkeleton } from "../../loading/skeleton"
import { useEffect, useState, type FormEvent } from "react"
import { useAppDispatch, useAppSelector } from "../../redux/hooks"
import { editProfile, UserProfile } from "../../redux/features/userSlice"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ProfileSchema, type ProfileData } from "../../utils/Validation"
import { useNavigate, useSearchParams } from "react-router-dom"



const EditProfile = () => {
    const dispatch = useAppDispatch()
    const {user,isStale} = useAppSelector(state=> state.userData)
    const navigate = useNavigate()
    useEffect(()=>{
        if(isStale || user?.hasPassword === undefined){
             dispatch(UserProfile())
        }
       
    },[dispatch])


    const {
        register,
        handleSubmit,
        reset,
        formState:{errors, isSubmitting}
    } = useForm<ProfileData>({
        resolver:zodResolver(ProfileSchema)
    })

    // fill the form with the existing values once the profile is loaded
    useEffect(()=>{
        if(user){
            reset({ name: user.name })
        }
    },[user, reset])

    const dataHandle = async (data:ProfileData)=>{
            try{
                await dispatch(editProfile(data)).unwrap()
                navigate('/myprofile')

            }catch(error){
                console.log('failed to update profile',error)
            }
    }
  return (
    <div className="min-h-screen max-md:[&_input]:text-base max-md:[&_button]:min-h-11 max-md:[overflow-wrap:anywhere] bg-[#f4f4f5]">

        <div className="mx-auto w-full max-w-xl px-4 py-8 sm:py-12">
            {/* Hero header */}
            <div className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-[#ff5a1f] via-[#ff6f2f] to-[#ff9a4d] px-6 py-7 shadow-lg shadow-orange-200/60 sm:px-8 sm:py-8">
                <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10" />
                <div className="pointer-events-none absolute -bottom-24 right-32 h-44 w-44 rounded-full bg-white/10" />

                <div className="relative flex items-center gap-4">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-xl font-bold text-white backdrop-blur">
                        {user?.name?.charAt(0).toUpperCase() ?? "?"}
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                            Edit profile
                        </h1>
                        <p className="mt-1 text-sm text-orange-50">
                            Update your name and email address.
                        </p>
                    </div>
                </div>
            </div>

            {/* Form card */}
            {isStale && !user ? <DetailSkeleton label="Loading profile form" layout="form" /> : <form
                onSubmit={handleSubmit(dataHandle)}
                className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:p-8"
            >
                <div className="flex flex-col gap-5">
                    {/* Name */}
                    <div>
                        <label htmlFor="name" className="mb-1.5 block text-sm font-semibold text-gray-700">
                            Full name
                        </label>
                        <div className="relative">
                            <svg
                                viewBox="0 0 24 24"
                                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                                <circle cx="12" cy="7" r="4" />
                            </svg>
                            <input
                                id="name"
                                {...register('name')}
                                type="text"
                                placeholder="Your full name"
                                className={`w-full rounded-xl border bg-white py-3 pl-11 pr-4 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:ring-2 ${
                                    errors.name
                                        ? "border-red-300 focus:border-red-400 focus:ring-red-100"
                                        : "border-gray-200 hover:border-orange-200 focus:border-[#ff5a1f] focus:ring-orange-100"
                                }`}
                            />
                        </div>
                        {errors.name && (
                            <p className="mt-1.5 text-xs font-medium text-red-500">
                                {errors.name.message}
                            </p>
                        )}
                    </div>

                    {/* Email */}
                    <div>
                        <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-gray-700">
                            Email address
                        </label>
                        <div className="relative">
                            <svg
                                viewBox="0 0 24 24"
                                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <rect x="3" y="5" width="18" height="14" rx="2" />
                                <path d="m3 7 9 6 9-6" />
                            </svg>
                            <input
                                id="email"
                                readOnly value={user?.email ?? ''}
                                type="email"
                                placeholder="you@example.com"
                                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 text-sm"
                            />
                        </div>
                    </div>
                </div>

                {/* Actions */}
                <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <button
                        type="button"
                        onClick={() => navigate('/myprofile')}
                        className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-100"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="rounded-xl bg-[#ff5a1f] px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-orange-200 transition hover:bg-[#e94e16] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {isSubmitting ? "Saving..." : "Save changes"}
                    </button>
                </div>
            </form>}
            {user && user.hasPassword !== undefined &&
                <EmailChange hasPassword={user.hasPassword} linked={!!user.googleLinked} />}
        </div>
    </div>
  )
}

export default EditProfile
function EmailChange({ hasPassword, linked }: { hasPassword: boolean, linked: boolean }) {
    const navigate = useNavigate()
    const [params] = useSearchParams()
    const [pending, setPending] = useState("")
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")
    const input = "w-full rounded-xl border border-gray-200 p-3 text-sm"
    const action = "rounded-xl bg-[#ff5a1f] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
    const card = "mt-5 space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (busy) return
        const form = event.currentTarget
        const data = new FormData(form)
        setBusy(true)
        setError("")
        try {
            if (!pending) {
                const email = String(data.get("email")).trim()
                await AUTH_Api.requestEmailChange(email, hasPassword ? String(data.get("currentpassword")) : undefined)
                form.reset()
                setPending(email)
            } else {
                const response = await AUTH_Api.verifyEmailChange(pending, String(data.get("otp")))
                expireSession()
                announceSession("logout")
                toast.success("Email updated. Please sign in again.")
                if (!response.data.data.notificationSent) toast.warning("We could not notify your previous address.")
                navigate("/auth/login", { replace: true })
            }
        } catch (err) {
            setError((axios.isAxiosError(err) && err.response?.data?.error?.message) || "Email verification failed. Please try again.")
        } finally {
            setBusy(false)
        }
    }

    return <>
        <form className={card} onSubmit={submit}>
            <h2 className="font-semibold">Change verified email</h2>
            {linked && params.has("link") && <p role="status">Google account linked.</p>}
            {pending ? <>
                <p role="status">Enter the code sent to {pending} within 10 minutes.</p>
                <input className={input} name="otp" aria-label="Verification code" autoComplete="one-time-code"
                    inputMode="numeric" pattern="[0-9]{6}" required />
                <button type="button" disabled={busy} onClick={() => { setPending(""); setError("") }}
                    className="mr-3 text-sm underline">Start again</button>
            </> : <>
                {!hasPassword && linked && params.has("reauth") && <p role="status">Google confirmed. Request your code within five minutes.</p>}
                {!hasPassword && linked && <a className="block text-sm underline" href={BASE_URL + "/auth/google/reauth"}>
                    Confirm your Google account before requesting a code
                </a>}
                <input className={input} type="email" name="email" aria-label="New email" placeholder="New email" required />
                {hasPassword && <input className={input} name="currentpassword" type="password" required
                    aria-label="Current password" placeholder="Current password" autoComplete="current-password" />}
            </>}
            <button className={action} disabled={busy}>{busy ? "Please wait…" : pending ? "Verify email" : "Send code"}</button>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </form>
        {hasPassword && !linked && <form className={card} method="post" action={BASE_URL + "/auth/google/link"}>
            <h2 className="font-semibold">Link a Google account with the same email</h2>
            <input className={input} name="currentpassword" type="password" required aria-label="Password for Google linking"
                placeholder="Current password" autoComplete="current-password" />
            <button className={action}>Link Google account</button>
        </form>}
    </>
}
