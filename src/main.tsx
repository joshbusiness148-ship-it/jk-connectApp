import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import './chat-list.css'
import './home-experience.css'
import './notification-story.css'
import './story-activity.css'
import './discover.css'
import './mobile-app.css'
import './full-upgrade.css'

import { startAppUpdates } from './lib/appUpdates'

startAppUpdates()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>
)