import { readPendingVerification, savePendingVerification } from "../utils/customerSession"
import { useEffect, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { OtpValidate } from "../utils/Validation"

import { resendOtp, veirifyingOtp } from "../redux/features/userSlice"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { useNavigate } from "react-router-dom"
import type { VerifyOtpRequest } from "../utils/apiTypes"
import { toast } from "react-toastify"

type OtpForm = {
  otp: string
}

const OtpVerify = () => {
  const [otp, setOtp] = useState("")
  const dispatch = useAppDispatch()
  const navigate = useNavigate()

  const inputRefs = useRef<(HTMLInputElement | null)[]>([])

  const { error,user } = useAppSelector((state) => state.userData)
  
  const email = user?.email || readPendingVerification()
  const {
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<OtpForm>({
    resolver: zodResolver(OtpValidate),
    mode: "onSubmit",
  })

  const [timeLeft, setTimeLeft] = useState(180)

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return

    const digit = value.slice(-1)

    const otpArray = otp.split("")
    otpArray[index] = digit

    const newOtp = otpArray.join("").slice(0, 6)

    setOtp(newOtp)
    setValue("otp", newOtp)

    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Backspace") {
      if (otp[index]) {
        const otpArray = otp.split("")
        otpArray[index] = ""

        const newOtp = otpArray.join("")

        setOtp(newOtp)
        setValue("otp", newOtp)
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus()
      }
    }
  }

  useEffect(() => {
    if (timeLeft <= 0) return

    const timer = setInterval(() => {
      setTimeLeft((prev) => prev - 1)
    }, 1000)

    return () => clearInterval(timer)
  }, [timeLeft])




const dataHandle = async (data: OtpForm) => {
  try {
    if (!email) {
      toast.error("Email not found. Please try again.")
      return
    }

    const verifyData: VerifyOtpRequest = {
      ...data,
      email,
    }

    savePendingVerification(email)
    await dispatch(veirifyingOtp(verifyData)).unwrap()

    toast.success("OTP verified successfully!")

    navigate("/")
  } catch (error) {
    console.log(error, "verification failed")
    toast.error("OTP verification failed. Please try again.")
  }
}



const sendOTp = async () => {
  try {
    if (!email) {
      toast.error("Email not found. Please try again.")
      return
    }

    await dispatch(resendOtp(email)).unwrap()

    setTimeLeft(180)

    toast.success("New OTP has been sent!")
  } catch (error) {
    console.log("resend otp failed", error)
    toast.error("Failed to resend OTP. Please try again.")
  }
}



  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-md">

        <h1 className="text-2xl font-bold text-center text-gray-800">
          Verify OTP
        </h1>

        <p className="mt-2 text-center text-sm text-gray-500">
          Enter the 6-digit OTP sent to your email
        </p>

        <form
          className="mt-8"
          onSubmit={handleSubmit(dataHandle)}
        >
          <div className="flex justify-center gap-3">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <input
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el
                }}
                type="text"
                maxLength={1}
                inputMode="numeric"
                value={otp[index] || ""}
                onChange={(e) =>
                  handleOtpChange(index, e.target.value)
                }
                onKeyDown={(e) => handleKeyDown(index, e)}
                className={`h-12 w-12 rounded-lg border text-center text-xl font-semibold outline-none ${
                  errors.otp
                    ? "border-red-500"
                    : "border-gray-300 focus:border-blue-500"
                }`}
              />
            ))}
          </div>

          {errors.otp && (
            <p className="mt-3 text-center text-sm text-red-500">
              {errors.otp.message}
            </p>
          )}

          <button
            type="submit"
            className="mt-6 w-full rounded-lg bg-blue-600 py-3 font-medium text-white hover:bg-blue-700"
          >
            Verify OTP
          </button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-sm text-gray-500">
            Didn't receive the OTP?
          </p>

          {timeLeft > 0 ? (
            <p className="mt-2 text-sm text-gray-500">
              Resend OTP in {Math.floor(timeLeft / 60)}:
              {String(timeLeft % 60).padStart(2, "0")}
            </p>
          ) : (
            <button
              onClick={() => sendOTp()}
              type="button"
              className="mt-2 font-medium text-blue-600 hover:text-blue-700"
            >
              Resend OTP
            </button>
          )}
        </div>

        {error && <p>{error}</p>}

      </div>
    </div>
  )
}

export default OtpVerify