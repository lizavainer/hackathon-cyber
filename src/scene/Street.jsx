import { useMemo } from 'react'
import * as THREE from 'three'
import { Grid } from '@react-three/drei'
import { STREET } from '../data/streetlights'

// Road, sidewalks, lane markings and a crosswalk at the intersection
function buildMarkings() {
  const half = STREET.length / 2
  const r = STREET.roadWidth / 2
  const walk = r + 1.6
  const y = 0.02
  const solid = []
  const dashed = []

  // curbs and sidewalk outer edges along the main road (gap at the cross street)
  for (const z of [-r, r, -walk, walk]) {
    solid.push(-half, y, z, -walk, y, z)
    solid.push(walk, y, z, half, y, z)
  }
  // curbs along the cross street
  for (const x of [-r, r, -walk, walk]) {
    solid.push(x, y, -half, x, y, -walk)
    solid.push(x, y, walk, x, y, half)
  }
  // dashed center lines
  for (let x = -half; x < half; x += 2.4) {
    if (Math.abs(x) < walk + 1) continue
    dashed.push(x, y, 0, x + 1.2, y, 0)
  }
  for (let z = -half; z < half; z += 2.4) {
    if (Math.abs(z) < walk + 1) continue
    dashed.push(0, y, z, 0, y, z + 1.2)
  }
  // crosswalk stripes on both sides of the intersection
  for (const cx of [-(walk + 0.8), walk + 0.8]) {
    for (let z = -r + 0.4; z < r - 0.2; z += 0.8) {
      dashed.push(cx - 0.6, y, z, cx + 0.6, y, z)
    }
  }

  const toGeo = (arr) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    return g
  }
  return { solid: toGeo(solid), dashed: toGeo(dashed) }
}

export default function Street() {
  const { solid, dashed } = useMemo(buildMarkings, [])

  return (
    <group>
      {/* asphalt, slightly lighter than the background */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.005}>
        <planeGeometry args={[STREET.length, STREET.roadWidth]} />
        <meshBasicMaterial color="#04182b" transparent opacity={0.9} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.006}>
        <planeGeometry args={[STREET.roadWidth, STREET.length]} />
        <meshBasicMaterial color="#04182b" transparent opacity={0.9} />
      </mesh>

      <lineSegments geometry={solid}>
        <lineBasicMaterial color="#3fb8f0" transparent opacity={0.8} />
      </lineSegments>
      <lineSegments geometry={dashed}>
        <lineBasicMaterial color="#9be8ff" transparent opacity={0.5} />
      </lineSegments>

      <Grid
        position-y={0}
        infiniteGrid
        cellSize={1}
        cellThickness={0.5}
        cellColor="#07263d"
        sectionSize={7}
        sectionThickness={0.8}
        sectionColor="#0d4c75"
        fadeDistance={90}
        fadeStrength={1.5}
      />
    </group>
  )
}
