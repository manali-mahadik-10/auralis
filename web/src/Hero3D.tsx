import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

export type SceneColors = { lit: string; dim: string; glow: string }
type Props = { progress: number | null; busy: boolean; colors: SceneColors; animate: boolean }

const N = 72
const HALF = ((N - 1) / 2) * 0.22

function Scene({ progress, busy, colors, animate }: Props) {
  const bars = useRef<THREE.InstancedMesh>(null)
  const group = useRef<THREE.Group>(null)
  const orb = useRef<THREE.Mesh>(null)
  const ring = useRef<THREE.Mesh>(null)
  const mouse = useRef({ x: 0, y: 0 })
  const invalidate = useThree((s) => s.invalidate)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const tmp = useMemo(() => new THREE.Color(), [])
  const lit = useMemo(() => new THREE.Color(colors.lit), [colors.lit])
  const dim = useMemo(() => new THREE.Color(colors.dim), [colors.dim])

  useEffect(() => {
    const move = (e: PointerEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1
      mouse.current.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [])

  // when animation is off, redraw only when something actually changed
  useEffect(() => {
    invalidate()
  }, [invalidate, progress, busy, lit, dim, animate])

  useFrame((state, delta) => {
    const m = bars.current
    const g = group.current
    if (!m || !g) return
    const t = animate ? state.clock.elapsedTime : 0
    const energy = busy ? 1 : 0.35
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1)
      const x = (i - (N - 1) / 2) * 0.22
      const wave = 0.5 + 0.5 * Math.sin(i * 0.35 + t * 2.4 * energy)
      const body = 0.55 + 0.45 * Math.sin(f * Math.PI)
      const h = 0.35 + (0.5 + 1.9 * energy * wave) * body
      dummy.position.set(x, 0, -((x / HALF) ** 2) * 2.2)
      dummy.scale.set(1, h, 1)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
      if (progress === null) tmp.lerpColors(lit, dim, f)
      else tmp.copy(f <= progress ? lit : dim)
      m.setColorAt(i, tmp)
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    g.rotation.y += (-0.35 + mouse.current.x * 0.3 - g.rotation.y) * 0.06
    g.rotation.x += (-0.2 + mouse.current.y * 0.12 - g.rotation.x) * 0.06
    if (animate && orb.current) {
      orb.current.rotation.x += delta * 0.5
      orb.current.rotation.y += delta * 0.7
    }
    if (animate && ring.current) ring.current.rotation.z += delta * 0.2
  })

  return (
    <group ref={group} position={[4.2, 0, 0]}>
      <instancedMesh ref={bars} args={[undefined, undefined, N]}>
        <boxGeometry args={[0.14, 1, 0.14]} />
        <meshStandardMaterial metalness={0.25} roughness={0.35} />
      </instancedMesh>
      <mesh ref={ring} position={[0, -2.1, -0.5]} rotation={[Math.PI / 2.3, 0, 0]}>
        <torusGeometry args={[4.6, 0.025, 12, 140]} />
        <meshStandardMaterial color={colors.glow} emissive={colors.glow} emissiveIntensity={0.8} />
      </mesh>
      <mesh ref={orb} position={[9.4, 1.5, 0.6]}>
        <icosahedronGeometry args={[0.85, 1]} />
        <meshStandardMaterial color={colors.glow} wireframe />
      </mesh>
    </group>
  )
}

export default function Hero3D(props: Props) {
  return (
    <Canvas
      frameloop={props.animate ? 'always' : 'demand'}
      dpr={[1, 1.5]}
      camera={{ position: [0, 0.3, 8.5], fov: 45 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
    >
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 6, 6]} intensity={2} />
      <pointLight position={[-5, 2, 4]} intensity={40} color={props.colors.glow} />
      <Scene {...props} />
    </Canvas>
  )
}