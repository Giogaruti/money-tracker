import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css' // Sposta l'import del CSS qui sopra
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
