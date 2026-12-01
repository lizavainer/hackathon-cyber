import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { mulberry32 } from './random'

const COUNT = 700
const TOP = 22

// Small glowing dots drifting upward, plus a few floating data readouts
export default function DataParticles() {
  const points = useRef()
  const { positions, speeds } = useMemo(() => {
    const rand = mulberry32(3)
    const positions = new Float32Array(COUNT * 3)
    const speeds = new Float32Array(COUNT)
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (rand() - 0.5) * 90
      positions[i * 3 + 1] = rand() * TOP
      positions[i * 3 + 2] = (rand() - 0.5) * 70
      speeds[i] = 0.2 + rand() * 0.8
    }
    return { positions, speeds }
  }, [])

  useFrame((_, dt) => {
    const arr = points.current.geometry.attributes.position.array
    for (let i = 0; i < COUNT; i++) {
      arr[i * 3 + 1] += speeds[i] * dt
      if (arr[i * 3 + 1] > TOP) arr[i * 3 + 1] = 0
    }
    points.current.geometry.attributes.position.needsUpdate = true
  })

  const readouts = [
    { p: [-18, 13, -16], t: '92,560' },
    { p: [14, 16, -22], t: '35,000' },
    { p: [26, 9, 15], t: 'LUX 41' },
    { p: [-30, 10, 18], t: '9,124' },
    { p: [6, 19, 24], t: 'C-1 OK' },
  ]

  return (
    <group>
      <points ref={points}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color={new THREE.Color(0.5, 1.6, 2.2)}
          size={0.13}
          sizeAttenuation
          transparent
          opacity={0.85}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      {readouts.map((r) => (
        <Html key={r.t} position={r.p} center zIndexRange={[5, 0]}>
          <div className="readout">{r.t}</div>
        </Html>
      ))}
    </group>
  )
}
