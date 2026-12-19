import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import ErrorBoundary from './components/common/ErrorBoundary.jsx'
import { AppDataProvider } from './context/AppDataContext.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import './styles/global.css'
import './styles/layout.css'
import './styles/components.css'
import './styles/themes.css'
import './styles/mymate2.css'

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <AuthProvider>
      <AppDataProvider>
        <App />
      </AppDataProvider>
    </AuthProvider>
  </ErrorBoundary>,
)
