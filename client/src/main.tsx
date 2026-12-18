import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Provider } from 'react-redux'
import {store} from './redux/store.ts'
import { BrowserRouter } from 'react-router-dom'


// Do not let a browser-restored document paint a snapshot of a previous session.
window.addEventListener("pagehide", event => {
  if (event.persisted) document.documentElement.style.visibility = "hidden"
})
window.addEventListener("pageshow", event => {
  if (event.persisted) window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
    <Provider store={store}>
    <App />
    </Provider>
    </BrowserRouter>
  </StrictMode>,
)
