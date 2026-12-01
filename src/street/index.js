// The 3D street drill-down is loaded only when it is opened, so three.js never slows down the main screen.
import { lazy } from 'react'

export const HAS_3D = true
export const StreetView = lazy(() => import('./StreetView.jsx'))
