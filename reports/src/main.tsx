import React from 'react'
import { createRoot } from 'react-dom/client'
import { ReportsApp } from './reports-app'
import './style.css'
import './control.css'
import './dashboard.css'
import './design-system.css'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode><ReportsApp /></React.StrictMode>,
)
