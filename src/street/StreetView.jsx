import { useEffect, useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import City from '../scene/City'
import Street from '../scene/Street'
import StreetLights from '../scene/StreetLights'
import DataParticles from '../scene/DataParticles'
import StreetPanel from './StreetPanel.jsx'
import { STREET, buildLights } from '../data/streetlights'
import { hm } from '../engine/time.js'
import './street.css'

const BG = '#020a14'

// Street-level drill-down: the original holographic street scene, driven by the live state
// of one asset from the data (the Dalet street-lighting controller in the stand-in scenario).
export default function StreetView({ snap, onClose }) {
  const [selectedId, setSelectedId] = useState(null)
  // the asset this street hangs on is named in the data (meta.street_view_asset)
  const asset = snap.assetById[snap.world.meta.street_view_asset] ?? snap.assets[0]
  const outageSince = asset.q >= 0.5 ? hm(asset.since ?? snap.at) : null
  const lights = useMemo(() => buildLights(outageSince), [outageSince])
  // floating readouts: the live state of that asset
  const labels = outageSince
    ? [`DARK SINCE ${outageSince}`, `${Math.round(asset.q * 100)}% OUT`, asset.upAt ? `BACK ~${hm(asset.upAt)}` : 'NO REPAIR TIME YET', 'WEST SIDE DARK', 'EAST SIDE LIT']
    : ['LIGHTING OK', 'CONTROLLER ONLINE']

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="street" role="dialog" aria-label="3D street view">
      <Canvas
        camera={{ position: [-30, 24, 30], fov: 42, near: 0.1, far: 300 }}
        dpr={[1, 2]}
        onPointerMissed={() => setSelectedId(null)}
      >
        <color attach="background" args={[BG]} />
        <fog attach="fog" args={[BG, 45, 115]} />

        <City />
        <Street />
        <StreetLights lights={lights} selectedId={selectedId} onSelect={setSelectedId} />
        <DataParticles labels={labels} />

        <OrbitControls
          target={[0, 1.5, 0]}
          autoRotate={!selectedId}
          autoRotateSpeed={0.35}
          enableDamping
          maxPolarAngle={Math.PI / 2.15}
          minDistance={8}
          maxDistance={80}
        />

        <EffectComposer>
          <Bloom mipmapBlur intensity={1.1} luminanceThreshold={0.25} luminanceSmoothing={0.3} />
          <Vignette offset={0.25} darkness={0.75} />
        </EffectComposer>
      </Canvas>

      <StreetPanel snap={snap} asset={asset} lights={lights} selectedId={selectedId} onSelect={setSelectedId} onClose={onClose} />
    </div>
  )
}
