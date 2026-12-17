import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import './App.css'
import NavBar from './components/NavBar'

type Mode = 'look' | 'pan' | 'gizmo' | null
type Tool = 'move' | 'rotate'
type AxisName = 'x' | 'y' | 'z'

const AXES: Record<AxisName, { dir: THREE.Vector3; color: number }> = {
  x: { dir: new THREE.Vector3(1, 0, 0), color: 0xe5484d },
  y: { dir: new THREE.Vector3(0, 1, 0), color: 0x30a46c },
  z: { dir: new THREE.Vector3(0, 0, 1), color: 0x3e63dd },
}

// Parameter t of the point on line (p0 + t*dir) closest to the ray.
const rayLineParam = (ray: THREE.Ray, p0: THREE.Vector3, dir: THREE.Vector3) => {
  const r = new THREE.Vector3().subVectors(ray.origin, p0)
  const b = ray.direction.dot(dir)
  const d = ray.direction.dot(r)
  const e = dir.dot(r)
  const denom = 1 - b * b
  if (Math.abs(denom) < 1e-6) return null
  return (e - b * d) / denom
}

function App() {
  const mountRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<{ setTool: (t: Tool) => void; addBox: () => void } | null>(null)
  const [tool, setToolState] = useState<Tool>('move')
  const [hasSelection, setHasSelection] = useState(false)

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

    // Shared geometry / material / edges for every box
    const geometry = new THREE.BoxGeometry(1.8, 1.8, 1.8)
    const material = new THREE.MeshStandardMaterial({ color: 0x2f6fdb, roughness: 0.45 })
    const edgesGeometry = new THREE.EdgesGeometry(geometry)
    const edgesMaterial = new THREE.LineBasicMaterial({ color: 0xffc400 })

    const boxes: THREE.Mesh[] = []
    let selectedBox: THREE.Mesh | null = null

    const createBox = (pos: THREE.Vector3) => {
      const m = new THREE.Mesh(geometry, material)
      m.position.copy(pos)
      // Selection outline (child of the box so it follows every transform)
      const outline = new THREE.LineSegments(edgesGeometry, edgesMaterial)
      outline.scale.setScalar(1.003)
      outline.visible = false
      m.add(outline) // children[0] is always the outline
      scene.add(m)
      boxes.push(m)
      return m
    }
    createBox(new THREE.Vector3(0, 0.9, 0)).rotation.y = rad(35)

    //  selection  
    let tool: Tool = 'move'
    let gizmo: THREE.Group | null = null

    const disposeGizmo = () => {
      if (!gizmo) return
      scene.remove(gizmo)
      gizmo.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose()
            ; (o.material as THREE.Material).dispose()
        }
      })
      gizmo = null
    }

    const gizmoMat = (color: number) =>
      new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })

    const tagMesh = (m: THREE.Mesh, axis: AxisName) => {
      m.userData.axis = axis
      m.renderOrder = 999
      return m
    }

    const buildGizmo = () => {
      disposeGizmo()
      if (!selectedBox) return
      const g = new THREE.Group()

        ; (Object.keys(AXES) as AxisName[]).forEach((name) => {
          const { color } = AXES[name]
          const part = new THREE.Group()

          if (tool === 'move') {
            // arrow: shaft + cone, pointing along +Y then oriented to the axis
            const shaft = tagMesh(
              new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.6, 12), gizmoMat(color)),
              name,
            )
            shaft.position.y = 0.8
            const cone = tagMesh(
              new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 16), gizmoMat(color)),
              name,
            )
            cone.position.y = 1.8
            part.add(shaft, cone)
            if (name === 'x') part.rotation.z = -Math.PI / 2
            if (name === 'z') part.rotation.x = Math.PI / 2
          } else {
            // ring + arrowhead tangent to it
            const R = 1.6
            const ring = tagMesh(
              new THREE.Mesh(new THREE.TorusGeometry(R, 0.045, 10, 72), gizmoMat(color)),
              name,
            )
            const head = tagMesh(
              new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 16), gizmoMat(color)),
              name,
            )
            head.position.set(R, 0, 0) // tangent at angle 0 is +Y, same as cone's default
            part.add(ring, head)
            if (name === 'x') part.rotation.y = Math.PI / 2
            if (name === 'y') part.rotation.x = Math.PI / 2
          }
          g.add(part)
        })

      g.position.copy(selectedBox.position)
      gizmo = g
      scene.add(g)
    }

    const setSelected = (m: THREE.Mesh | null) => {
      if (selectedBox) selectedBox.children[0].visible = false
      selectedBox = m
      if (m) m.children[0].visible = true
      setHasSelection(!!m)
      buildGizmo()
    }

    const setTool = (t: Tool) => {
      tool = t
      setToolState(t)
      buildGizmo()
    }

    // Spawn a new box in front of the camera, on the ground, and select it
    const addBox = () => {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
      const pos = camera.position.clone().addScaledVector(dir, 6)
      pos.y = 0.9
      setSelected(createBox(pos))
    }
    apiRef.current = { setTool, addBox }

    //  camera 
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

    //  keyboard 
    const keys = new Set<string>()
    const actionKeys = new Set([
      'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyE', 'KeyC', 'Space', 'KeyQ',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    ])
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') e.preventDefault()
      if (e.ctrlKey || e.metaKey) return
      if (e.code === 'KeyG') return setTool('move')
      if (e.code === 'KeyR') return setTool('rotate')
      if (e.code === 'KeyA' && e.shiftKey) return addBox()
      if (e.code === 'Escape') return setSelected(null)
      if (!actionKeys.has(e.code)) return
      keys.add(e.code)
      e.preventDefault()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code)
    }
    const held = (...codes: string[]) => codes.some((c) => keys.has(c))
    const onBlur = () => keys.clear()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)

    //  pointer 
    let mode: Mode = null
    let lastX = 0
    let lastY = 0
    let dragDistance = 0
    const axis = new THREE.Vector3()

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const castFrom = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      camera.updateMatrixWorld()
      raycaster.setFromCamera(ndc, camera)
      return raycaster.ray
    }
    let dragAxis: AxisName = 'x'
    let moveStartT = 0
    const moveStartPos = new THREE.Vector3()
    const rotPlane = new THREE.Plane()
    const rotPrev = new THREE.Vector3()
    const tmp = new THREE.Vector3()
    const tmp2 = new THREE.Vector3()

    const onPointerDown = (e: PointerEvent) => {
      if (e.altKey) {
        mode = 'pan'
      } else {
        const ray = castFrom(e)

        // 1) gizmo handle?
        if (gizmo && selectedBox) {
          const hit = raycaster.intersectObjects(gizmo.children, true)[0]
          if (hit) {
            dragAxis = hit.object.userData.axis as AxisName
            const dir = AXES[dragAxis].dir
            if (tool === 'move') {
              const t = rayLineParam(ray, selectedBox.position, dir)
              if (t !== null) {
                moveStartT = t
                moveStartPos.copy(selectedBox.position)
                mode = 'gizmo'
              }
            } else {
              rotPlane.setFromNormalAndCoplanarPoint(dir, selectedBox.position)
              if (ray.intersectPlane(rotPlane, tmp)) {
                rotPrev.copy(tmp).sub(selectedBox.position)
                mode = 'gizmo'
              }
            }
          }
        }
        if (mode !== 'gizmo') {
          mode = 'look'
          dragDistance = 0
        }
      }
      lastX = e.clientX
      lastY = e.clientY
      dom.setPointerCapture(e.pointerId)
      dom.style.cursor = mode === 'pan' ? 'move' : mode === 'gizmo' ? 'pointer' : 'grabbing'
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

      if (mode === 'gizmo') {
        if (!selectedBox) return
        const ray = castFrom(e)
        const dir = AXES[dragAxis].dir
        if (tool === 'move') {
          const t = rayLineParam(ray, moveStartPos, dir)
          if (t !== null) {
            selectedBox.position.copy(moveStartPos).addScaledVector(dir, t - moveStartT)
          }
        } else if (ray.intersectPlane(rotPlane, tmp)) {
          tmp.sub(selectedBox.position)
          const angle = Math.atan2(tmp2.crossVectors(rotPrev, tmp).dot(dir), rotPrev.dot(tmp))
          selectedBox.rotateOnWorldAxis(dir, angle)
          rotPrev.copy(tmp)
        }
        return
      }

      dragDistance += Math.abs(dx) + Math.abs(dy)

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

    const onPointerUp = (e: PointerEvent) => {
      // a click (no real drag) selects / deselects
      if (mode === 'look' && dragDistance < 4) {
        castFrom(e)
        const hit = raycaster.intersectObjects(boxes, false)[0]
        setSelected(hit ? (hit.object as THREE.Mesh) : null)
      }
      mode = null
      dom.style.cursor = e.altKey ? 'move' : 'grab'
    }

    const onPointerCancel = (e: PointerEvent) => {
      mode = null
      dom.style.cursor = e.altKey ? 'move' : 'grab'
    }

    dom.addEventListener('pointerdown', onPointerDown)
    dom.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('pointerup', onPointerUp)
    dom.addEventListener('pointercancel', onPointerCancel)

    let last = performance.now()
    const speed = 4

    renderer.setAnimationLoop((time) => {
      const dt = Math.min((time - last) / 1000, 0.1)
      last = time

      if (keys.size) {
        const ix = (held('KeyD', 'ArrowRight') ? 1 : 0) - (held('KeyA', 'ArrowLeft') ? 1 : 0)
        const iy = (held('KeyE', 'Space', 'ArrowUp') ? 1 : 0) - (held('KeyQ', 'KeyC', 'ArrowDown') ? 1 : 0)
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

      // keep the gizmo on the object and a constant size on screen
      if (gizmo && selectedBox) {
        gizmo.position.copy(selectedBox.position)
        gizmo.scale.setScalar(Math.max(0.3, camera.position.distanceTo(selectedBox.position) * 0.1))
      }

      renderer.render(scene, camera)
    })

    return () => {
      apiRef.current = null
      renderer.setAnimationLoop(null)
      resizeObserver.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      dom.removeEventListener('pointerdown', onPointerDown)
      dom.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('pointerup', onPointerUp)
      dom.removeEventListener('pointercancel', onPointerCancel)
      disposeGizmo()
      scene.remove(...boxes)
      edgesGeometry.dispose()
      edgesMaterial.dispose()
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
      <div className="panel3d" ref={mountRef} style={{ position: 'relative' }}>
        <div style={{ position: 'absolute', top: '.5em', right: '.5em', display: 'flex', gap: 6, zIndex: 1 }}>
          <button onClick={() => apiRef.current?.addBox()}>Add Box (⇧A)</button>
          <button className={tool === 'move' ? 'active' : ''} onClick={() => apiRef.current?.setTool('move')}>
            Move (G)
          </button>
          <button className={tool === 'rotate' ? 'active' : ''} onClick={() => apiRef.current?.setTool('rotate')}>
            Rotate (R)
          </button>
        </div>
      </div>
    </div>
  )
}

export default App