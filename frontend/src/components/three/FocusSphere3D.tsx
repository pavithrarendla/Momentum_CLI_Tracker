import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

interface FocusSphere3DProps {
  status: 'idle' | 'running' | 'paused' | 'break'
  progressRatio: number // 0..1
}

/**
 * Kinetic 3D Focus Orb for the Focus Timer page.
 * Shifts rotation tempo and luminous accent color across idle, running, paused, and break states.
 */
export function FocusSphere3D({ status, progressRatio }: FocusSphere3DProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef({ status, progressRatio })
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    stateRef.current = { status, progressRatio }
  }, [status, progressRatio])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let renderer: THREE.WebGLRenderer | null = null
    let frameId = 0

    try {
      const size = 260
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50)
      camera.position.z = 5.1

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(size, size)
      el.innerHTML = ''
      el.appendChild(renderer.domElement)

      scene.add(new THREE.AmbientLight(0xe0e7ff, 0.9))
      const light = new THREE.PointLight(0x818cf8, 22, 20)
      light.position.set(3, 3, 4)
      scene.add(light)

      const knotMat = new THREE.MeshStandardMaterial({
        color: 0x4f46e5,
        emissive: 0x3730a3,
        emissiveIntensity: 0.45,
        metalness: 0.55,
        roughness: 0.25,
        wireframe: false,
      })
      const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.92, 0.22, 96, 16), knotMat)
      scene.add(knot)

      const outerRingMat = new THREE.MeshBasicMaterial({
        color: 0x818cf8,
        transparent: true,
        opacity: 0.45,
      })
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.025, 16, 100), outerRingMat)
      scene.add(outerRing)

      const innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.42, 0.018, 16, 100),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 })
      )
      innerRing.rotation.x = Math.PI / 3
      scene.add(innerRing)

      const clock = new THREE.Clock()
      const animate = () => {
        frameId = requestAnimationFrame(animate)
        const dt = clock.getDelta()
        const t = clock.getElapsedTime()
        const cur = stateRef.current

        const speed =
          cur.status === 'running' ? 0.85 : cur.status === 'break' ? 0.55 : cur.status === 'paused' ? 0.12 : 0.28

        knot.rotation.y += dt * speed
        knot.rotation.x += dt * speed * 0.45
        outerRing.rotation.z -= dt * speed * 0.5
        innerRing.rotation.y += dt * speed * 0.7

        const targetColor =
          cur.status === 'break'
            ? 0x10b981
            : cur.status === 'paused'
              ? 0xf59e0b
              : cur.status === 'running'
                ? 0x6366f1
                : 0x64748b

        knotMat.color.lerp(new THREE.Color(targetColor), 0.08)
        outerRingMat.color.lerp(new THREE.Color(targetColor), 0.08)

        const breath = 1 + Math.sin(t * (cur.status === 'running' ? 2.1 : 1.0)) * 0.04
        knot.scale.setScalar(breath)

        renderer!.render(scene, camera)
      }
      animate()

      return () => {
        cancelAnimationFrame(frameId)
        knot.geometry.dispose()
        knotMat.dispose()
        outerRing.geometry.dispose()
        outerRingMat.dispose()
        innerRing.geometry.dispose()
        ;(innerRing.material as THREE.Material).dispose()
        renderer?.dispose()
      }
    } catch {
      setFallback(true)
      return undefined
    }
  }, [])

  if (fallback) {
    return (
      <div className="flex h-[240px] w-[240px] items-center justify-center rounded-full border-2 border-indigo-500/30 bg-indigo-950/20">
        <div className="h-32 w-32 rounded-full border-2 border-indigo-400/60 animate-pulse-glow" />
      </div>
    )
  }

  return <div ref={containerRef} className="mx-auto flex h-[260px] w-[260px] items-center justify-center" aria-hidden="true" />
}
