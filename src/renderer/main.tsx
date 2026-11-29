import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import './styles.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<App />)
