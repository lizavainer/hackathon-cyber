import { useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import City from './scene/City'
import Street from './scene/Street'
import StreetLights from './scene/StreetLights'
import DataParticles from './scene/DataParticles'
import Panel from './Panel'
import { LIGHTS } from './data/streetlights'

const BG = '#020a14'

export default function App() {
  const [selectedId, setSelectedId] = useState(null)

  return (
    <div className="app">
      <Canvas
        camera={{ position: [-30, 24, 30], fov: 42, near: 0.1, far: 300 }}
        dpr={[1, 2]}
        onPointerMissed={() => setSelectedId(null)}
      >
        <color attach="background" args={[BG]} />
        <fog attach="fog" args={[BG, 45, 115]} />

        <City />
        <Street />
        <StreetLights lights={LIGHTS} selectedId={selectedId} onSelect={setSelectedId} />
        <DataParticles />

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

      <Panel lights={LIGHTS} selectedId={selectedId} onSelect={setSelectedId} />
    </div>
  )
}
