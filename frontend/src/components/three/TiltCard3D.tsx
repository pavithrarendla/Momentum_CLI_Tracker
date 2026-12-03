import React, { useRef, useState } from 'react'
import { cn } from '@/utils/cn'

interface TiltCard3DProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTilt?: number
  glare?: boolean
  children: React.ReactNode
}

/**
 * Interactive 3D perspective card with subtle spatial tilt and specular light reflection.
 */
export function TiltCard3D({
  maxTilt = 7,
  glare = true,
  className,
  children,
  ...props
}: TiltCard3DProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [transform, setTransform] = useState('perspective(1200px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)')
  const [glarePos, setGlarePos] = useState({ x: 50, y: 50, opacity: 0 })

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    const rotateY = (px - 0.5) * maxTilt * 2
    const rotateX = (0.5 - py) * maxTilt * 2
    setTransform(
      `perspective(1200px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(1.012,1.012,1.012)`
    )
    setGlarePos({ x: px * 100, y: py * 100, opacity: 0.14 })
  }

  const handleMouseLeave = () => {
    setTransform('perspective(1200px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)')
    setGlarePos((prev) => ({ ...prev, opacity: 0 }))
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ transform, transformStyle: 'preserve-3d' }}
      className={cn(
        'relative transition-transform duration-300 ease-out will-change-transform',
        className
      )}
      {...props}
    >
      {glare && (
        <div
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            opacity: glarePos.opacity,
            background: `radial-gradient(circle at ${glarePos.x}% ${glarePos.y}%, rgba(129, 140, 248, 0.55), transparent 60%)`,
          }}
        />
      )}
      {children}
    </div>
  )
}
