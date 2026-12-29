import '@fontsource-variable/schibsted-grotesk/wght.css'
import '@fontsource/dela-gothic-one/latin-400.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { preparePrinting } from './ui/printing'
import { App } from './App'

preparePrinting()
createRoot(document.getElementById('root')!).render(<App />)
