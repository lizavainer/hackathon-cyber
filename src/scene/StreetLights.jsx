import { useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'

const POLE_H = 3
const CYAN = new THREE.Color(0.6, 2.2, 3.2) // > 1 so bloom picks it up
const RED = new THREE.Color(3.5, 0.15, 0.25)

function Light({ light, selected, onSelect }) {
  const lamp = useRef()
  const ring = useRef()
  const beam = useRef()
  const [hovered, setHovered] = useState(false)
  const bad = light.status !== 'ok'
  const dir = light.z > 0 ? -1 : 1 // the arm points toward the middle of the road
  const lampZ = dir * 1.1
  const phase = (light.x * 0.37) % 1

  useFrame(({ clock }) => {
    if (!bad) return
    const t = clock.elapsedTime
    const k =
      light.status === 'flicker'
        ? Math.sin(t * 23) * Math.sin(t * 7.3) > 0.15 ? 1 : 0.15 // irregular flicker
        : 0.55 + 0.45 * Math.sin(t * 4) // steady pulse
    lamp.current.material.color.copy(RED).multiplyScalar(k)

    const s = (t * 0.7 + phase) % 1
    ring.current.scale.setScalar(0.4 + s * 2.6)
    ring.current.material.opacity = (1 - s) * 0.9
    beam.current.material.opacity = 0.25 + 0.25 * k
  })

  const lineColor = bad ? '#ff4060' : '#5cd8ff'

  return (
    <group
      position={[light.x, 0, light.z]}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(light.id)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        setHovered(false)
        document.body.style.cursor = 'auto'
      }}
    >
      {/* pole and arm */}
      <mesh position-y={POLE_H / 2}>
        <cylinderGeometry args={[0.05, 0.07, POLE_H, 6]} />
        <meshBasicMaterial color={lineColor} transparent opacity={0.85} />
      </mesh>
      <mesh position={[0, POLE_H, lampZ / 2]}>
        <boxGeometry args={[0.06, 0.06, Math.abs(lampZ)]} />
        <meshBasicMaterial color={lineColor} transparent opacity={0.85} />
      </mesh>

      {/* lamp head */}
      <mesh ref={lamp} position={[0, POLE_H - 0.08, lampZ]}>
        <sphereGeometry args={[bad ? 0.2 : 0.14, 16, 16]} />
        <meshBasicMaterial color={bad ? RED : CYAN} toneMapped={false} />
      </mesh>

      {bad ? (
        <>
          {/* expanding alert ring on the ground */}
          <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.04, lampZ]}>
            <ringGeometry args={[0.55, 0.7, 48]} />
            <meshBasicMaterial color={RED} toneMapped={false} transparent depthWrite={false} />
          </mesh>
          {/* red dot on the ground */}
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.05, lampZ]}>
            <circleGeometry args={[0.28, 24]} />
            <meshBasicMaterial color={RED} toneMapped={false} />
          </mesh>
          {/* tall marker beam so faults are visible from far away */}
          <mesh ref={beam} position={[0, 6, lampZ]}>
            <cylinderGeometry args={[0.035, 0.035, 12, 6]} />
            <meshBasicMaterial
              color={RED}
              toneMapped={false}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </>
      ) : (
        <>
          {/* light cone and pool of light on the road */}
          <mesh position={[0, POLE_H / 2 - 0.1, lampZ]}>
            <coneGeometry args={[1.3, POLE_H - 0.1, 24, 1, true]} />
            <meshBasicMaterial
              color="#1d8fd6"
              transparent
              opacity={0.07}
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, lampZ]}>
            <circleGeometry args={[1.3, 32]} />
            <meshBasicMaterial
              color="#1d8fd6"
              transparent
              opacity={0.22}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </>
      )}

      {/* invisible, larger hit box so lights are easy to click */}
      <mesh position={[0, POLE_H / 2, lampZ / 2]}>
        <boxGeometry args={[1.2, POLE_H + 0.6, 2]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {(bad || selected || hovered) && (
        <Html position={[0, bad ? 4.4 : 3.8, lampZ]} center zIndexRange={[10, 0]}>
          <div className={`tag ${bad ? 'tag-bad' : ''} ${selected ? 'tag-selected' : ''}`}>
            {light.id} · {light.status === 'ok' ? 'ONLINE' : light.status.toUpperCase()}
          </div>
        </Html>
      )}
    </group>
  )
}

export default function StreetLights({ lights, selectedId, onSelect }) {
  return (
    <group>
      {lights.map((l) => (
        <Light key={l.id} light={l} selected={selectedId === l.id} onSelect={onSelect} />
      ))}
    </group>
  )
}
