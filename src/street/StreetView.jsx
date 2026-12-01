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
import { STATUS } from '../engine/status.js'
import { hm } from '../engine/time.js'
import './street.css'

const BG = '#020a14'

// Street-level drill-down of the power outage: the original holographic street scene,
// now driven by the live state of Substation 7.
export default function StreetView({ snap, onClose }) {
  const [selectedId, setSelectedId] = useState(null)
  const feeder = snap.assetById[STREET.feeder]
  const outageSince = STATUS[feeder.status].failed ? hm(feeder.state.failedSince) : null
  const lights = useMemo(() => buildLights(outageSince), [outageSince])
  // floating readouts: the facts of the outage as the electric company reported them
  const note = outageSince ? feeder.state.note : ''
  const labels = outageSince
    ? [`TRIPPED ${outageSince}`, note.match(/\d+ of \d+ feeders down/i)?.[0], note.match(/[\d,]+ households/i)?.[0], 'WEST FEEDER DOWN', 'EAST FEEDER LIVE'].filter(Boolean)
    : ['SUBSTATION 7 OK', 'BOTH FEEDERS LIVE']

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

      <StreetPanel snap={snap} lights={lights} selectedId={selectedId} onSelect={setSelectedId} onClose={onClose} />
    </div>
  )
}
