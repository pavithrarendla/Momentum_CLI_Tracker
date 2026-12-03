import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

interface MomentumOrbit3DProps {
  className?: string
  intensity?: 'hero' | 'subtle'
}

/**
 * Hardware-accelerated Three.js 3D orbital productivity visualization.
 * Depicts Momentum's synchronized time rings (Desktop, Browser, Focus) orbiting a core
 * with glowing telemetry nodes and smooth cursor-reactive 3D camera parallax.
 */
export function MomentumOrbit3D({ className = '', intensity = 'hero' }: MomentumOrbit3DProps) {
  const mountRef = useRef<HTMLDivElement>(null)
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let renderer: THREE.WebGLRenderer | null = null
    let frameId = 0

    try {
      const width = container.clientWidth || 720
      const height = container.clientHeight || 520

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100)
      camera.position.set(0, 0.4, 8.2)

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(width, height)
      container.innerHTML = ''
      container.appendChild(renderer.domElement)

      // Lighting
      const ambient = new THREE.AmbientLight(0xc7d2fe, 0.85)
      scene.add(ambient)
      const keyLight = new THREE.PointLight(0x818cf8, 28, 30)
      keyLight.position.set(4.5, 4, 6)
      scene.add(keyLight)
      const rimLight = new THREE.PointLight(0x38bdf8, 22, 30)
      rimLight.position.set(-5, -3, 4)
      scene.add(rimLight)

      const rootGroup = new THREE.Group()
      rootGroup.position.set(intensity === 'hero' ? 1.15 : 0, 0, 0)
      scene.add(rootGroup)

      // 1. Central Momentum Polyhedron Core (wireframe + translucent inner solid)
      const coreGeo = new THREE.IcosahedronGeometry(1.05, 1)
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x312e81,
        emissive: 0x4f46e5,
        emissiveIntensity: 0.45,
        roughness: 0.22,
        metalness: 0.65,
        transparent: true,
        opacity: 0.88,
      })
      const coreMesh = new THREE.Mesh(coreGeo, coreMat)
      rootGroup.add(coreMesh)

      const wireGeo = new THREE.IcosahedronGeometry(1.18, 1)
      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x818cf8,
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      })
      const wireMesh = new THREE.Mesh(wireGeo, wireMat)
      rootGroup.add(wireMesh)

      // 2. Three Tilted Orbital Time Rings (Desktop Tracker, Browser Tabs, Focus Sessions)
      const ringSpecs = [
        { radius: 2.05, tube: 0.022, color: 0x6366f1, rotX: 1.15, rotY: 0.35, speed: 0.32 },
        { radius: 2.75, tube: 0.018, color: 0x38bdf8, rotX: 0.72, rotY: -0.65, speed: -0.24 },
        { radius: 3.45, tube: 0.015, color: 0x10b981, rotX: 1.42, rotY: 0.9, speed: 0.17 },
      ]

      const orbitGroups: { group: THREE.Group; speed: number }[] = []

      ringSpecs.forEach((spec, idx) => {
        const g = new THREE.Group()
        g.rotation.set(spec.rotX, spec.rotY, idx * 0.5)

        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(spec.radius, spec.tube, 20, 120),
          new THREE.MeshBasicMaterial({
            color: spec.color,
            transparent: true,
            opacity: intensity === 'hero' ? 0.58 : 0.34,
          })
        )
        g.add(torus)

        // Two glowing telemetry satellites per ring
        for (let s = 0; s < 2; s++) {
          const angle = s * Math.PI + idx * 0.8
          const node = new THREE.Mesh(
            new THREE.SphereGeometry(0.085, 16, 16),
            new THREE.MeshBasicMaterial({ color: s === 0 ? 0xffffff : spec.color })
          )
          node.position.set(Math.cos(angle) * spec.radius, Math.sin(angle) * spec.radius, 0)
          g.add(node)
        }

        rootGroup.add(g)
        orbitGroups.push({ group: g, speed: spec.speed })
      })

      // 3. Ambient 3D Productivity Particle Constellation
      const particleCount = intensity === 'hero' ? 140 : 75
      const positions = new Float32Array(particleCount * 3)
      for (let i = 0; i < particleCount; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 14
        positions[i * 3 + 1] = (Math.random() - 0.5) * 9
        positions[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1.5
      }
      const pGeo = new THREE.BufferGeometry()
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const pMat = new THREE.PointsMaterial({
        color: 0xa5b4fc,
        size: 0.045,
        transparent: true,
        opacity: 0.65,
      })
      const particles = new THREE.Points(pGeo, pMat)
      scene.add(particles)

      // Smooth cursor parallax
      const pointer = { x: 0, y: 0 }
      const onPointerMove = (e: MouseEvent) => {
        pointer.x = (e.clientX / window.innerWidth - 0.5) * 2
        pointer.y = (e.clientY / window.innerHeight - 0.5) * 2
      }
      window.addEventListener('mousemove', onPointerMove, { passive: true })

      const handleResize = () => {
        if (!container || !renderer) return
        const w = container.clientWidth || 720
        const h = container.clientHeight || 520
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        renderer.setSize(w, h)
      }
      window.addEventListener('resize', handleResize)

      const clock = new THREE.Clock()
      const animate = () => {
        frameId = requestAnimationFrame(animate)
        const t = clock.getElapsedTime()

        if (!reducedMotion) {
          coreMesh.rotation.y = t * 0.25
          coreMesh.rotation.x = Math.sin(t * 0.3) * 0.22
          wireMesh.rotation.y = -t * 0.18
          wireMesh.rotation.z = t * 0.12
          const pulse = 1 + Math.sin(t * 1.6) * 0.035
          coreMesh.scale.setScalar(pulse)

          orbitGroups.forEach(({ group, speed }) => {
            group.rotation.z += speed * 0.008
          })
          particles.rotation.y = t * 0.025
        }

        // Smooth camera lerp to pointer
        camera.position.x += (pointer.x * 0.65 - camera.position.x) * 0.04
        camera.position.y += (-pointer.y * 0.45 + 0.35 - camera.position.y) * 0.04
        camera.lookAt(rootGroup.position.x * 0.35, 0, 0)

        renderer!.render(scene, camera)
      }
      animate()

      return () => {
        cancelAnimationFrame(frameId)
        window.removeEventListener('mousemove', onPointerMove)
        window.removeEventListener('resize', handleResize)
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
            obj.geometry?.dispose()
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose())
            } else {
              obj.material?.dispose()
            }
          }
        })
        renderer?.dispose()
      }
    } catch {
      setFallback(true)
      return undefined
    }
  }, [intensity])

  if (fallback) {
    return (
      <div className={`pointer-events-none relative overflow-hidden ${className}`}>
        <div className="absolute right-[10%] top-1/2 h-80 w-80 -translate-y-1/2 rounded-full border border-indigo-400/30 animate-orbit-spin" />
        <div className="absolute right-[15%] top-1/2 h-56 w-56 -translate-y-1/2 rounded-full border border-sky-400/30 animate-pulse-glow" />
      </div>
    )
  }

  return <div ref={mountRef} className={`pointer-events-none ${className}`} aria-hidden="true" />
}
