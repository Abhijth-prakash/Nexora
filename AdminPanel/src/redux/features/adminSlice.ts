import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { BaseAdmin } from "../../utils/BaseType";
import type { Email, LoginData,  Resetpassdata } from "../../utils/validation";
import axios from "axios";
import { Admin_Api } from "../../utils/api";


type AdminState = {
  sessionEnded: boolean
  verifiedGuardId?: string
  expiresAt?: number
  admin: BaseAdmin | null
  loading: boolean,
  Authenticated : boolean,
  error: string | null
}

const initialState: AdminState = {
  sessionEnded: false,
  admin: null,
  loading: false,
  error: null,
  Authenticated:false
}

export const adminSessionEvent = "nexora.admin.sessionChanged"
const signedOut = { ...initialState, sessionEnded: true }

export const checkAdminSession = createAsyncThunk(
  "admin/session",
  async (_guardId: string, { signal }) => {
    // A failed logout can leave the HttpOnly cookie intact. Storage can only deny access.
    let signedOutLocally = false
    try {
      signedOutLocally = localStorage.getItem(adminSessionEvent) === "logout"
    } catch { /* Without storage the server must still validate the cookie. */ }
    if (signedOutLocally) throw new Error("Admin signed out")
    const session = await Admin_Api.session(signal)
    if (!session?.admin?._id || !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()) {
      throw new Error("Invalid admin session")
    }
    return session
  }
)

//admin login
export const login = createAsyncThunk(
    'admin/login',
    async (adminData:LoginData,{ rejectWithValue })=>{
        try{

            const response = await Admin_Api.login(adminData)
            return response.data.admin

        }catch(error){

            if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "login failed. Please try again."
        );
      }

      return rejectWithValue(
        "login failed. Please try again."
      );

        }
    }
)


//admin/forgetpass

export const Forgetpass =  createAsyncThunk(
    'admin/resetpass',
    async (Email:Email, { rejectWithValue })=>{
        try{
        const response = await Admin_Api.Forgetpass(Email)
        return response.data
        }catch(error){

                if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "Registration failed. Please try again."
        );
      }

      return rejectWithValue(
        "Registration failed. Please try again."
      );

        }

    }
)

//admin/reset passs

export const resetPass = createAsyncThunk(
    "admin/forgetpass",
    async(adminData:Resetpassdata,{rejectWithValue})=>{
        try{
                const response = await Admin_Api.Resetpass(adminData)
                return response.data
        }catch(error){

        if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "Registration failed. Please try again."
        );
      }

      return rejectWithValue(
        "Registration failed. Please try again."
      );

            
        }


    }
)


//logout admin

export const Logout = createAsyncThunk(
    'admin/logout',
    async(_,{rejectWithValue})=>{
        try{
            const response = await Admin_Api.logout()
            return response.data

        }catch(error){
             if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "logout failed. Please try again."
        );
      }

      return rejectWithValue(
        "logout failed. Please try again."
      );

        }
    }
)



const adminSLice = createSlice({
    name:"adminslice",
    initialState,
    reducers:{ clearAdminSession: () => signedOut },
    extraReducers: (build)=>{
        build


        .addCase(checkAdminSession.pending, state => {
          state.verifiedGuardId = undefined
        })
        .addCase(checkAdminSession.fulfilled, (_, { payload, meta }) => ({
          ...initialState,
          admin: payload.admin,
          Authenticated: true,
          verifiedGuardId: meta.arg,
          expiresAt: payload.expiresAt,
        }))
        .addCase(checkAdminSession.rejected, (state, action) =>
          action.meta.aborted ? state : signedOut
        )

        //login
        .addCase(login.pending,(state)=>{
            state.loading = true
            state.error = null
        })
        .addCase(login.fulfilled,(state,action)=>{
            state.loading = false
            state.admin = action.payload
            state.Authenticated = true
            state.sessionEnded = false
            state.error = null
        })
        .addCase(login.rejected,(state,action)=>{
            state.loading= false
            state.error = action.payload as string
        })

        //forgetpass
        .addCase(Forgetpass.pending,(state)=>{
            state.loading = true
            state.error = null
        })
        .addCase(Forgetpass.fulfilled,(state)=>{
            state.loading = false
            state.error = null
        })
        .addCase(Forgetpass.rejected,(state,action)=>{
            state.loading= false
            state.error = action.payload as string
        })

        //resetpass
        .addCase(resetPass.pending,(state)=>{
            state.loading = true
            state.error = null
        })
        .addCase(resetPass.fulfilled,(state)=>{
            state.loading = false
            state.error = null
        })
        .addCase(resetPass.rejected,(state,action)=>{
            state.loading= false
            state.error = action.payload as string
        })

        //logout
        .addCase(Logout.pending, () => ({ ...signedOut, loading: true }))
        .addCase(Logout.fulfilled, () => signedOut)
        .addCase(Logout.rejected, () => signedOut)

    }
}
    
) 

export const { clearAdminSession } = adminSLice.actions

export default adminSLice.reducer