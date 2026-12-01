import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mulberry32 } from './random'

// Generates wireframe buildings on both sides of the street.
// Rows further from the street are taller, which gives the skyline look.
function generateBuildings() {
  const rand = mulberry32(7)
  const buildings = []
  const rows = 5
  const rowDepth = 7

  for (const side of [-1, 1]) {
    for (let row = 0; row < rows; row++) {
      const zCenter = side * (9.5 + row * rowDepth)
      for (const [xStart, xEnd] of [[-46, -5.5], [5.5, 46]]) {
        let x = xStart
        while (x < xEnd) {
          const w = Math.min(1.8 + rand() * 3.6, xEnd - x)
          if (w > 1.2) {
            const d = 2.5 + rand() * 3.5
            const tower = rand() < 0.12
            const base = 1.2 + row * 1.6
            const h = tower ? 10 + rand() * 16 + row * 2 : base + Math.pow(rand(), 2) * (5 + row * 3)
            buildings.push({
              x: x + w / 2,
              z: zCenter + (rand() - 0.5) * 1.2,
              w: w - 0.4,
              d,
              h,
            })
          }
          x += w + 0.3 + rand() * 0.6
        }
      }
    }
  }
  return buildings
}

function buildEdgeGeometries(buildings) {
  const edges = []
  const floors = []
  const rand = mulberry32(99)

  for (const { x, z, w, d, h } of buildings) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2
    const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
    for (let i = 0; i < 4; i++) {
      const [ax, az] = c[i]
      const [bx, bz] = c[(i + 1) % 4]
      edges.push(ax, 0, az, bx, 0, bz) // bottom
      edges.push(ax, h, az, bx, h, bz) // roof
      edges.push(ax, 0, az, ax, h, az) // vertical corner
    }
    // floor lines, like the window bands in the reference image
    const floorH = 0.7
    for (let y = floorH; y < h - 0.2; y += floorH) {
      if (rand() < 0.25) continue
      for (let i = 0; i < 4; i++) {
        const [ax, az] = c[i]
        const [bx, bz] = c[(i + 1) % 4]
        floors.push(ax, y, az, bx, y, bz)
      }
    }
  }

  const toGeo = (arr) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    return g
  }
  return { edges: toGeo(edges), floors: toGeo(floors) }
}

export default function City() {
  const buildings = useMemo(generateBuildings, [])
  const { edges, floors } = useMemo(() => buildEdgeGeometries(buildings), [buildings])
  const boxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), [])
  const fills = useRef()

  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    buildings.forEach((b, i) => {
      m.compose(
        new THREE.Vector3(b.x, 0, b.z),
        new THREE.Quaternion(),
        new THREE.Vector3(b.w, b.h, b.d),
      )
      fills.current.setMatrixAt(i, m)
    })
    fills.current.instanceMatrix.needsUpdate = true
  }, [buildings])

  return (
    <group>
      {/* transparent glass volumes */}
      <instancedMesh ref={fills} args={[boxGeo, undefined, buildings.length]}>
        <meshBasicMaterial
          color="#0a3a63"
          transparent
          opacity={0.22}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>

      {/* bright outline edges */}
      <lineSegments geometry={edges}>
        <lineBasicMaterial color="#56d6ff" transparent opacity={0.75} depthWrite={false} />
      </lineSegments>

      {/* faint floor bands */}
      <lineSegments geometry={floors}>
        <lineBasicMaterial color="#2a8fc4" transparent opacity={0.22} depthWrite={false} />
      </lineSegments>
    </group>
  )
}
