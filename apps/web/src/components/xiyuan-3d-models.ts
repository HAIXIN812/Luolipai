import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from 'maplibre-gl'
import { MercatorCoordinate } from 'maplibre-gl'

export const XIYUAN_3D_LAYER_ID = 'xiyuan-v1-3d-models'

/**
 * 西苑校区 3D 模型原点（与 xiyuan-campus.json center 一致）
 * axes: ["east", "up", "south"], units: "m"
 */
export const XIYUAN_3D_ORIGIN: [number, number] = [112.3674, 34.6634]

export interface XiyuanModelPlacement {
  id: string
  file: string
  eastM: number
  southM: number
  rotYDeg: number
  scale?: number
}

/**
 * 西苑首批 10 栋核心地标建筑摆放表（坐标由 xiyuan-campus.json 真实轮廓中心换算）
 * 所有 GLB 在 Blender 中正面朝 -Y（glTF 导出后正面朝 +Z 即正南），rotYDeg 按校园路网方位角对齐。
 */
export const XIYUAN_3D_PLACEMENTS: readonly XiyuanModelPlacement[] = [
  { id: 'w-367116323', file: 'w-367116323_main_building.glb', eastM: -87.26, southM: -216.09, rotYDeg: -18.37 },
  { id: 'w-367116407', file: 'w-367116407_food_plaza.glb', eastM: 22.58, southM: -243.50, rotYDeg: -19.43 },
  { id: 'w-370032572', file: 'w-370032572_library.glb', eastM: -95.01, southM: 15.93, rotYDeg: -19.06 },
  { id: 'w-370032573', file: 'w-370032573_vehicle_college.glb', eastM: -128.76, southM: 171.01, rotYDeg: -17.69 },
  { id: 'w-370032574', file: 'w-370032574_corner_stairs_b6.glb', eastM: 124.22, southM: 116.93, rotYDeg: -19.59 },
  { id: 'w-370032576', file: 'w-370032576_gymnasium.glb', eastM: -167.69, southM: 258.48, rotYDeg: -19.53 },
  { id: 'w-370032580', file: 'w-370032580_academic_b3.glb', eastM: 17.99, southM: 125.13, rotYDeg: 160.62 },
  { id: 'w-370032632', file: 'w-370032632_admin_building.glb', eastM: -124.84, southM: 113.03, rotYDeg: -18.73 },
  // 校门独立地标（西苑南院北门：西苑路 × 玉兰路交口 [112.36820, 34.66389]）
  { id: 'poi-xiyuan-gate-south-north', file: 'xiyuan_main_gate.glb', eastM: 73.24, southM: -54.16, rotYDeg: 161.50 }
]

/** 按 xiyuan-campus.json 真实轮廓批量生成的剩余 26 栋具名建筑（1–11 号公寓楼、南苑餐厅、2/7/8/9/10/11 号楼、游泳馆、澡堂等） */
export const XIYUAN_REST_PACK_FILE = 'xiyuan_campus_rest.glb'
export const XIYUAN_REST_IDS: readonly string[] = [
  'w-367116327', 'w-367116338', 'w-367116341', 'w-367116362', 'w-367116367',
  'w-367116424', 'w-367116432', 'w-367116443', 'w-370032528', 'w-370032575',
  'w-370032578', 'w-370032581', 'w-370032582', 'w-370032608', 'w-370032612',
  'w-370032613', 'w-370032617', 'w-370032621', 'w-370032636', 'w-370032638',
  'w-370032645', 'w-370032647', 'w-370032654', 'w-370032655', 'w-370032657',
  'w-370032663'
]

/** 已由精细 3D 模型替换的全部 34 栋 OSM 楼栋 ID（3D 模式下隐藏对应 2.5D 挤出避免重影） */
export const XIYUAN_3D_REPLACED_IDS: string[] = [
  ...XIYUAN_3D_PLACEMENTS.filter((p) => p.id.startsWith('w-')).map((p) => p.id),
  ...XIYUAN_REST_IDS
]

const glbCache = new Map<string, Promise<THREE.Group>>()

function resolveModelUrl(file: string): string {
  const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/')
  return `${base}models/xiyuan/${file}`
}

function loadModelGroup(loader: GLTFLoader, file: string): Promise<THREE.Group> {
  const cached = glbCache.get(file)
  if (cached) return cached
  const task = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      resolveModelUrl(file),
      (gltf) => {
        const group = gltf.scene
        group.name = `xiyuan-${file}`
        group.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.frustumCulled = false
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const mat of mats) {
            if (!mat) continue
            if ('envMapIntensity' in mat) {
              ;(mat as THREE.MeshStandardMaterial).envMapIntensity = 0.75
            }
          }
        })
        resolve(group)
      },
      undefined,
      (err) => {
        glbCache.delete(file)
        reject(err)
      }
    )
  })
  glbCache.set(file, task)
  return task
}

export interface Xiyuan3DLayerHandle {
  layer: CustomLayerInterface
  setDark: (dark: boolean) => void
  dispose: () => void
}

export function createXiyuan3DLayer(options: {
  dark: boolean
  onBuildingsReady: (replacedIds: string[]) => void
  onFallbackError: (err: unknown) => void
}): Xiyuan3DLayerHandle {
  let darkMode = options.dark
  let disposed = false
  let mapInstance: MapLibreMap | null = null
  let renderer: THREE.WebGLRenderer | null = null
  const loader = new GLTFLoader()

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const rootGroup = new THREE.Group()
  rootGroup.name = 'xiyuan-3d-root'
  scene.add(rootGroup)

  const hemiLight = new THREE.HemisphereLight(0xf6faff, 0xd4dde8, 1.15)
  hemiLight.position.set(0, 400, 0)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfff7ea, 1.15)
  sunLight.position.set(-220, 360, 260)
  scene.add(sunLight)

  const fillLight = new THREE.DirectionalLight(0xd2e4ff, 0.45)
  fillLight.position.set(240, 180, -220)
  scene.add(fillLight)

  const applyLighting = (isDark: boolean) => {
    if (isDark) {
      hemiLight.color.setHex(0x7ca2d6)
      hemiLight.groundColor.setHex(0x1f3640)
      hemiLight.intensity = 0.92
      sunLight.color.setHex(0x9ec0f2)
      sunLight.intensity = 0.72
      fillLight.color.setHex(0x43628e)
      fillLight.intensity = 0.38
    } else {
      hemiLight.color.setHex(0xf4f9ff)
      hemiLight.groundColor.setHex(0xdce6d9)
      hemiLight.intensity = 1.75
      sunLight.color.setHex(0xfffaf0)
      sunLight.intensity = 1.35
      fillLight.color.setHex(0xdceaff)
      fillLight.intensity = 0.62
    }
  }
  applyLighting(darkMode)

  const originMerc = MercatorCoordinate.fromLngLat(XIYUAN_3D_ORIGIN, 0)
  const meterScale = originMerc.meterInMercatorCoordinateUnits()
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2)
  const modelMatrix = new THREE.Matrix4()
    .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
    .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
    .multiply(rotX)

  const mvpMatrix = new THREE.Matrix4()

  const startLoading = async () => {
    try {
      const [heroResults, restResult] = await Promise.all([
        Promise.allSettled(
          XIYUAN_3D_PLACEMENTS.map(async (item) => {
            const tpl = await loadModelGroup(loader, item.file)
            return { item, group: tpl.clone(true) }
          })
        ),
        loadModelGroup(loader, XIYUAN_REST_PACK_FILE)
          .then((tpl) => tpl.clone(true))
          .catch(() => null)
      ])
      if (disposed) return
      const loadedIds: string[] = []
      for (const r of heroResults) {
        if (r.status !== 'fulfilled') continue
        const { item, group } = r.value
        group.position.set(item.eastM, 0, item.southM)
        group.rotation.set(0, (item.rotYDeg * Math.PI) / 180, 0)
        if (item.scale && item.scale !== 1) {
          group.scale.setScalar(item.scale)
        }
        rootGroup.add(group)
        if (item.id.startsWith('w-')) loadedIds.push(item.id)
      }
      if (restResult) {
        rootGroup.add(restResult)
        loadedIds.push(...XIYUAN_REST_IDS)
      }
      if (loadedIds.length === 0) {
        options.onFallbackError(new Error('No Xiyuan 3D models loaded'))
        return
      }
      options.onBuildingsReady(loadedIds)
      mapInstance?.triggerRepaint()
    } catch (err) {
      if (!disposed) {
        console.error('[Xiyuan3D] GLB load failed, falling back to MapLibre extrusions:', err)
        options.onFallbackError(err)
      }
    }
  }

  const layer: CustomLayerInterface = {
    id: XIYUAN_3D_LAYER_ID,
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      mapInstance = map
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: false
      })
      renderer.autoClear = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.18
      void startLoading()
    },
    render(_gl, renderOptions: CustomRenderMethodInput) {
      if (disposed || !renderer || rootGroup.children.length === 0) return
      const mainMatrix = renderOptions.defaultProjectionData?.mainMatrix ?? renderOptions.modelViewProjectionMatrix
      mvpMatrix.fromArray(mainMatrix as unknown as number[])
      camera.projectionMatrix.copy(mvpMatrix).multiply(modelMatrix)
      renderer.resetState()
      renderer.render(scene, camera)
    },
    onRemove() {
      disposed = true
      rootGroup.clear()
      renderer?.dispose()
      renderer = null
      mapInstance = null
    }
  }

  return {
    layer,
    setDark(nextDark: boolean) {
      darkMode = nextDark
      applyLighting(nextDark)
      mapInstance?.triggerRepaint()
    },
    dispose() {
      disposed = true
      rootGroup.clear()
    }
  }
}
