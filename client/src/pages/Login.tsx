import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react"
import { useMobile } from "../utils/useMobile"
import NexoraLogo from "../components/NexoraLogo"
import { BASE_URL } from "../config"
import { isLogoutPending, savePendingVerification } from "../utils/customerSession"
import { logout } from "../redux/features/userSlice"
import { useState, useEffect } from 'react'
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { LoginSchema } from "../utils/Validation"
import type { LoginData } from "../utils/Validation"
import { useNavigate, Link, useSearchParams, useLocation } from "react-router-dom"
import { useAppDispatch } from "../redux/hooks"
import { Loginuser } from "../redux/features/userSlice"
import { toast } from "react-toastify"


const Login = () => {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginData>({
    resolver: zodResolver(LoginSchema)
  })

  const mobile = useMobile()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()

  const [showPassword, setShowPassword] = useState(false)

  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const oauthFailed = searchParams.has("error")
  useEffect(() => {
    if (!oauthFailed) return
    setSubmitError("Google sign-in could not be completed. Please try again.")
    setSearchParams(params => {
      const next = new URLSearchParams(params)
      next.delete("error")
      return next
    }, { replace: true, state: location.state })
  }, [oauthFailed, setSearchParams, location.state])

const datahandle = async (data: LoginData) => {
  setSubmitError(null);
  try {
    await dispatch(Loginuser(data)).unwrap();
    navigate(location.state?.afterLogin === "/users/orders" ? "/users/orders" : "/", { replace: true });
  } catch (error) {
    if (error === "EMAIL_VERIFICATION_REQUIRED") {
      savePendingVerification(data.email)
      navigate("/auth/verify", { state: { resume: true } })
      return
    }
    setSubmitError(typeof error === "string" ? error : "Sign-in failed. Please try again.");
  }
};

  const googleButton = (
    <a
      href={`${BASE_URL}/auth/google`}
      onClick={event => {
        if (!isLogoutPending()) return
        event.preventDefault()
        void dispatch(logout()).unwrap().then(
          () => window.location.assign(`${BASE_URL}/auth/google`),
          () => toast.error("Could not end the previous session. Please try again."),
        )
      }}
      className="w-full h-11 max-md:h-12 max-md:rounded-xl max-md:bg-white max-md:text-sm max-md:font-semibold flex items-center justify-center gap-2 border border-[#D8D0C3] text-[13px] font-medium text-[#4D4943] hover:border-[#14110F] transition-colors duration-300"
    >
      {mobile && (
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
          <path fill="#FFC107" d="M43.6 20H24v8h11.3A12 12 0 1 1 32 15l5.7-5.7A20 20 0 1 0 44 24c0-1.4-.1-2.7-.4-4Z" />
          <path fill="#FF3D00" d="M6.3 14.7 12.9 19A12 12 0 0 1 32 15l5.7-5.7A20 20 0 0 0 6.3 14.7Z" />
          <path fill="#4CAF50" d="m6.2 33.2 6.6-4.5A12 12 0 0 0 32 33l6.1 5.1A20 20 0 0 1 6.2 33.2Z" />
          <path fill="#1976D2" d="M43.6 20H24v8h11.3a12 12 0 0 1-3.4 5l6.2 5.1A20 20 0 0 0 44 24c0-1.4-.1-2.7-.4-4Z" />
        </svg>
      )}
      Continue with Google
    </a>
  )

  const divider = (
    <div className="flex items-center gap-4 my-4 md:my-7">
      <div className="flex-1 h-px bg-[#E0D9CE]" />
      <p className="text-[10px] max-md:text-xs max-md:text-[#736b61] tracking-wider text-[#8B8377]">
        OR
      </p>
      <div className="flex-1 h-px bg-[#E0D9CE]" />
    </div>
  )

  const fieldClass = "w-full h-11 px-0.5 bg-transparent border-0 border-b border-[#D8D0C3] text-[15px] text-[#14110F] placeholder:text-[#B5AD9F] outline-none transition-colors duration-300 focus:border-[#C1583C] max-md:h-[50px] max-md:scroll-my-5 max-md:rounded-xl max-md:border max-md:bg-white max-md:pl-11 max-md:text-base max-md:placeholder:text-stone-500 max-md:focus:ring-2 max-md:focus:ring-[#C1583C]/15 max-md:aria-invalid:border-red-600"
  const labelClass = "block text-[11px] tracking-[0.15em] uppercase text-[#4D4943] mb-2.5 max-md:mb-1.5 max-md:text-sm max-md:font-semibold max-md:normal-case max-md:tracking-normal"
  const iconClass = "pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500"

  return (
    <div
      className="md:min-h-screen grid grid-cols-1 lg:grid-cols-2"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >

      {/* Tablet and desktop promotion */}
      {!mobile && <div className="relative bg-[#14110F] text-[#F5F2EC] px-8 py-12 md:px-14 lg:px-20 flex flex-col justify-between overflow-hidden min-h-[420px] lg:min-h-screen">

        <div className="absolute bottom-[-10%] right-[6%] w-[420px] h-[420px] rounded-full bg-gradient-to-br from-[#C1583C] to-[#7A3323] opacity-90" />

        <img
          src="https://images.unsplash.com/photo-1509631179647-0177331693ae?w=900&q=80"
          alt="Nexora model"
          className="absolute bottom-0 right-[2%] h-[92%] w-auto object-contain object-bottom z-10 select-none pointer-events-none"
        />

        <div className="relative z-20">
          <h1 className="w-fit rounded-lg bg-[#14110F] p-2 -m-2">
            <NexoraLogo light className="h-9" />
          </h1>
        </div>

        <div className="relative z-20 max-w-md mb-4">

          <p className="text-[13px] text-[#E8785A] mb-4 tracking-[0.15em] uppercase font-medium">
            Welcome back
          </p>

          <h2
            className="text-4xl md:text-5xl lg:text-[3.25rem] font-light leading-[1.05] tracking-tight"
            style={{ fontFamily: "'Fraunces', serif" }}
          >
            Your style.
            <br />
            Your world.
          </h2>

          <p className="mt-6 text-[15px] leading-7 text-[#BDB5A8] max-w-xs">
            Sign in to discover your latest favorite orders and personalized
            recommendations.
          </p>

        </div>

      </div>}


      {/* Sign in */}
      <div className="bg-[#FDFBF8] flex items-center px-5 min-[375px]:px-6 md:px-14 lg:px-20 md:py-10 md:min-h-screen max-md:min-h-svh max-md:items-start max-md:pt-[max(env(safe-area-inset-top),clamp(1.25rem,calc(30svh-11rem),6rem))] max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))]">

        <div className="w-full min-w-0 max-w-md mx-auto max-md:[overflow-wrap:anywhere]">

          {/* Heading */}
          {mobile ? (
            <div className="mb-6">
              <NexoraLogo className="h-7" />
              <h1 className="mt-6 text-[32px] leading-tight tracking-tight text-[#14110F]" style={{ fontFamily: "'Fraunces', serif" }}>
                Welcome back
              </h1>
              <p className="mt-1 text-sm text-stone-600">Sign in to your Nexora account</p>
            </div>
          ) : <div className="mb-8 text-center">

            <h2
              className="text-3xl md:text-4xl font-light text-[#14110F] leading-tight"
              style={{ fontFamily: "'Fraunces', serif" }}
            >
              Welcome back
            </h2>

            <p className="mt-3 text-sm text-[#8B8377]">
              Sign in to your Nexora account
            </p>

          </div>}

          {!mobile && <>{googleButton}{divider}</>}

          {submitError && <p role="alert" className="text-sm text-red-600 max-md:mb-3">{submitError}</p>}
          <form
            onSubmit={handleSubmit(datahandle)}
            className="md:space-y-6"
          >

            {/* Email */}
            <div>

              <label htmlFor="login-email" className={labelClass}>
                Email Address
              </label>

              <div className="relative">
                {mobile && <Mail size={18} aria-hidden="true" className={iconClass} />}
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? "login-email-error" : undefined}
                  placeholder="Enter your email address"
                  {...register('email')}
                  className={`${fieldClass} max-md:pr-3`}
                />
              </div>

              {errors.email && (
                <p id="login-email-error" className="mt-1.5 text-xs text-[#B3453A]">
                  {errors.email.message}
                </p>
              )}

            </div>


            {/* Password */}
            <div className="max-md:mt-4">

              <label htmlFor="login-password" className={labelClass}>
                Password
              </label>

              <div className="relative">

                {mobile && <LockKeyhole size={18} aria-hidden="true" className={iconClass} />}
                <input
                  id="login-password"
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? "login-password-error" : undefined}
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  {...register('password')}
                  className={`${fieldClass} pr-12`}
                />

                <button
                  type="button"
                  aria-label={mobile ? (showPassword ? "Hide password" : "Show password") : undefined}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute max-md:grid max-md:size-11 max-md:place-items-center max-md:text-stone-600 right-0.5 top-1/2 -translate-y-1/2 text-[11px] tracking-wide text-[#8B8377] hover:text-[#14110F] transition-colors"
                >
                  {mobile ? (showPassword ? <EyeOff size={19} /> : <Eye size={19} />) : (showPassword ? "Hide" : "Show")}
                </button>

              </div>

              {errors.password && (
                <p id="login-password-error" className="mt-1.5 text-xs text-[#B3453A]">
                  {errors.password.message}
                </p>
              )}

            </div>


            {/* Remember me / Forgot password */}
            <div className="flex items-center justify-between pt-1 max-md:flex-wrap max-md:gap-x-2">

              <label className="flex items-center gap-2 text-[13px] text-[#8B8377] max-md:min-h-11 max-md:text-stone-600">

                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 max-md:size-4 accent-[#C1583C]"
                />

                Remember me

              </label>

              <Link
                to="/auth/forgetpass"
                className="text-[13px] max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:text-[#9E432A] text-[#C1583C] font-medium hover:text-[#8B3E2A] transition-colors"
              >
                Forgot password?
              </Link>

            </div>


            {/* Submit */}
            <input
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              value={isSubmitting ? "Signing in…" : "Sign In"}
              className="w-full h-12 mt-1 max-md:rounded-xl max-md:text-base max-md:font-semibold max-md:tracking-normal max-md:disabled:cursor-wait max-md:disabled:opacity-70 max-md:bg-[#AB492F] bg-[#C1583C] text-[#FAF9F6] text-[13px] tracking-[0.1em] font-medium cursor-pointer transition-all duration-300 hover:bg-[#14110F]"
            />

          </form>


          {mobile && <>{divider}{googleButton}</>}

          {/* Create account link */}
          <p className="mt-6 text-center text-sm text-[#8B8377] max-md:mt-2 max-md:text-[13px] max-md:text-stone-600">

            Don't have an account?{" "}

            <Link
              to="/auth/register"
              className="max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:font-semibold max-md:text-[#9E432A] text-[#C1583C] font-medium hover:text-[#8B3E2A] transition-colors"
            >
              Create an account →
            </Link>

          </p>


          {/* Secure message */}
          <div className="hidden md:flex items-center justify-center gap-2 mt-8 pt-6 border-t border-[#E0D9CE]">

            <span className="text-xs">
              🔒
            </span>

            <p className="text-[10px] tracking-wider text-[#8B8377]">
              SECURE &amp; ENCRYPTED CHECKOUT
            </p>

          </div>


          <p className="mt-3 text-center text-[10px] text-[#B5AD9F] max-md:mt-1 max-md:text-xs max-md:leading-5 max-md:text-stone-600 max-md:[&_span]:text-stone-600">

            By signing in, you agree to Nexora's{" "}

            <span className="text-[#8B8377] underline cursor-pointer">
              Terms
            </span>{" "}

            and{" "}

            <span className="text-[#8B8377] underline cursor-pointer">
              Privacy Policy
            </span>.

          </p>


          <p className="hidden md:block mt-4 text-center text-[10px] text-[#B5AD9F]">
            © {new Date().getFullYear()} Nexora
          </p>

        </div>

      </div>

    </div>
  )
}

export default Login

