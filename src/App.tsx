import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import './App.css'
import NavBar from './components/NavBar'

type Mode = 'look' | 'pan' | null

function App() {
  const mountRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const rad = (d: number) => (d * Math.PI) / 180

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const dom = renderer.domElement
    dom.style.touchAction = 'none'
    dom.style.cursor = 'grab'
    mount.appendChild(dom)

    scene.add(new THREE.AmbientLight(0xffffff, 0.55))
    const light = new THREE.DirectionalLight(0xffffff, 0.9)
    light.position.set(3, 4, 5)
    scene.add(light)

    const grid = new THREE.GridHelper(20, 20, 0x6b7a8a, 0x9aa7b4)
    const gridMaterial = grid.material as THREE.LineBasicMaterial
    gridMaterial.transparent = true
    gridMaterial.opacity = 0.6
    scene.add(grid)

    const geometry = new THREE.BoxGeometry(1.8, 1.8, 1.8)
    const material = new THREE.MeshStandardMaterial({ color: 0x2f6fdb, roughness: 0.45 })
    const box = new THREE.Mesh(geometry, material)
    box.position.y = 0.9
    box.rotation.y = rad(35)
    scene.add(box)

    const look = { yaw: 0, pitch: -0.25 }
    camera.position.set(0, 3, 8)
    camera.rotation.order = 'YXZ'
    const updateCamera = () => camera.rotation.set(look.pitch, look.yaw, 0)
    updateCamera()

    const resize = () => {
      const w = dom.clientWidth
      const h = dom.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(dom)
    resize()

    const keys = new Set<string>()
    const actionKeys = new Set([
      'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyE', 'Space', 'KeyQ',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    ])
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') e.preventDefault()
      if (!actionKeys.has(e.code) || e.ctrlKey || e.metaKey) return
      keys.add(e.code)
      e.preventDefault()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code)
    }
    const held = (...codes: string[]) => codes.some((c) => keys.has(c));
    const onBlur = () => keys.clear()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)

    let mode: Mode = null
    let lastX = 0
    let lastY = 0
    const axis = new THREE.Vector3()

    const onPointerDown = (e: PointerEvent) => {
      mode = e.altKey ? 'pan' : 'look'
      lastX = e.clientX
      lastY = e.clientY
      dom.setPointerCapture(e.pointerId)
      dom.style.cursor = mode === 'pan' ? 'move' : 'grabbing'
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!mode) {
        dom.style.cursor = e.altKey ? 'move' : 'grab'
        return
      }
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY

      if (mode === 'look') {
        look.yaw -= dx * 0.008
        look.pitch = Math.min(1.5, Math.max(-1.5, look.pitch - dy * 0.008))
        updateCamera()
      } else {
        axis.set(1, 0, 0).applyQuaternion(camera.quaternion)
        camera.position.addScaledVector(axis, -dx * 0.01)
        axis.set(0, 1, 0).applyQuaternion(camera.quaternion)
        camera.position.addScaledVector(axis, dy * 0.01)
      }
    }

    const endDrag = (e: PointerEvent) => {
      mode = null
      dom.style.cursor = e.altKey ? 'move' : 'grab'
    }

    dom.addEventListener('pointerdown', onPointerDown)
    dom.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('pointerup', endDrag)
    dom.addEventListener('pointercancel', endDrag)

    let last = performance.now()
    const speed = 4

    renderer.setAnimationLoop((time) => {
      const dt = Math.min((time - last) / 1000, 0.1)
      last = time

      if (keys.size) {
        const ix = (held('KeyD', 'ArrowRight') ? 1 : 0) - (held('KeyA', 'ArrowLeft') ? 1 : 0)
        const iy = (held('KeyE', 'Space', 'ArrowUp') ? 1 : 0) - (held('KeyQ', 'ArrowDown') ? 1 : 0)
        const iz = (held('KeyW') ? 1 : 0) - (held('KeyS') ? 1 : 0)
        const len = Math.hypot(ix, iy, iz)
        if (len > 0) {
          const step = (speed * dt) / len
          axis.set(0, 0, -1).applyQuaternion(camera.quaternion)
          camera.position.addScaledVector(axis, iz * step)
          axis.set(1, 0, 0).applyQuaternion(camera.quaternion)
          camera.position.addScaledVector(axis, ix * step)
          camera.position.y += iy * step
        }
      }

      renderer.render(scene, camera)
    })

    return () => {
      renderer.setAnimationLoop(null)
      resizeObserver.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      dom.removeEventListener('pointerdown', onPointerDown)
      dom.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('pointerup', endDrag)
      dom.removeEventListener('pointercancel', endDrag)
      geometry.dispose()
      material.dispose()
      grid.geometry.dispose()
      gridMaterial.dispose()
      renderer.dispose()
      mount.removeChild(dom)
    }
  }, [])

  return (
    <div className="app">
      <NavBar></NavBar>
      <div className="panel3d" ref={mountRef} />
    </div>
  )
}

export default App