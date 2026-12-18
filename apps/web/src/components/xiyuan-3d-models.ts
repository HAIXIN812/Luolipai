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

/** 西苑主干道与核心广场景观路灯坐标 [eastM, southM]（深色夜景模式自动点亮） */
const XIYUAN_STREETLAMPS: readonly [number, number][] = [
  [-315.9, 297.5], [-285.1, 308.5], [-254.3, 319.3], [-223.6, 329.8], [-193.8, 340.1],
  [-165.1, 350.2], [-136.4, 360.3], [-107.6, 370.4], [-78.9, 380.5], [-306.9, 36.5],
  [-297.2, 8.3], [-287.6, -19.9], [-277.9, -48.1], [-267.3, -78.8], [-255.8, -111.9],
  [-244.2, -145.0], [105.9, -68.1], [63.1, -82.5], [27.6, -94.6], [-6.0, -106.1],
  [-37.6, -117.0], [-69.3, -127.9], [-101.0, -138.8], [-132.7, -149.5], [61.7, -56.9],
  [87.8, -48.1], [118.7, -37.8], [149.7, -27.5], [180.6, -17.1], [211.5, -6.8],
  [240.6, 3.2], [267.9, 13.0], [295.1, 22.8], [282.1, -8.2], [253.5, -18.1],
  [-270.8, -98.6], [-225.0, -156.8], [-198.2, -147.1], [-171.4, -137.5], [-144.6, -127.9],
  [-116.2, -117.9], [-86.1, -107.6], [-56.1, -97.3], [-234.7, -172.3], [-226.4, -196.7],
  [-217.2, -224.1], [-208.0, -251.6], [-198.7, -279.0], [-157.1, -157.8], [-186.6, -167.9],
  [-216.2, -177.9], [215.6, -31.1], [181.7, -42.6], [147.9, -54.1], [-19.7, -84.9],
  [26.3, -69.1], [-254.7, -190.9], [-282.4, -200.4], [-310.1, -209.8],
  // 广场核心景观氛围灯（主楼广场、图书馆前、国旗广场、3号楼前、体育馆前、北苑餐厅前）
  [-92.0, -196.0], [-74.0, -202.0], [-104.0, 36.0], [-82.0, 29.0],
  [65.0, -28.0], [50.0, 12.0], [34.0, 56.0], [18.0, 96.0],
  [-155.0, 222.0], [-178.0, 228.0], [16.0, -224.0], [32.0, -230.0]
]

const glbCache = new Map<string, Promise<THREE.Group>>()

function resolveModelUrl(file: string): string {
  const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/')
  return `${base}models/xiyuan/${file}`
}

function isGlassOrEntryMaterial(name: string): boolean {
  return /glass|window|door|entry|curtain/i.test(name)
}

function isAccentSkylightMaterial(name: string): boolean {
  return /skyblue|roof_blue/i.test(name)
}

/**
 * 为玻璃/门厅材质注入程序化建筑「内透」着色器：
 * - 按真实米制房间网格（3.4m × 3.6m）有机随机亮灯（底层大厅 ~80%，楼上房间 ~62%）
 * - 2700K 暖琥珀 / 3200K 书房金 / 3800K 暖象牙白三阶建筑色温自然混搭
 * - 室内由上至下柔和光强渐变，呈现真实建筑模型「内透」纵深层次，日间 uNightMix=0 零影响
 */
function patchMaterialForNightInterior(
  mat: THREE.MeshStandardMaterial,
  nightUniform: { value: number },
  isEntry: boolean
) {
  if (mat.userData.__xiyuanNightPatched) return
  mat.userData.__xiyuanNightPatched = true
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform
    shader.uniforms.uIsEntry = { value: isEntry ? 1.0 : 0.0 }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vXiyuanWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vXiyuanWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNightMix;
uniform float uIsEntry;
varying vec3 vXiyuanWorldPos;
float xyHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uNightMix > 0.01) {
  vec3 roomCell = vec3(
    floor((vXiyuanWorldPos.x + 512.0) / 3.4),
    floor(max(0.0, vXiyuanWorldPos.y) / 3.6),
    floor((vXiyuanWorldPos.z + 512.0) / 3.4)
  );
  float h1 = xyHash(roomCell);
  float h2 = xyHash(roomCell + vec3(19.3, 7.1, 31.7));
  float isGround = 1.0 - step(4.6, vXiyuanWorldPos.y);
  float threshold = mix(0.38, 0.18, max(isGround, uIsEntry));
  float lit = step(threshold, h1);

  // 房间内部纵深渐变：靠近天花板灯带略亮、窗台下方柔和衰减（真内透质感）
  float fy = fract(max(0.0, vXiyuanWorldPos.y) / 3.6);
  float vertGrad = 0.56 + 0.44 * smoothstep(0.12, 0.88, fy);
  float horzVar = 0.86 + 0.14 * sin((vXiyuanWorldPos.x + vXiyuanWorldPos.z) * 1.45 + h2 * 6.2831);

  // 三阶高级建筑色温：暖琥珀(2700K) / 书房暖金(3200K) / 柔象牙白(3800K)
  vec3 warmAmber = vec3(1.00, 0.66, 0.30);
  vec3 warmGold  = vec3(1.00, 0.81, 0.50);
  vec3 softIvory = vec3(1.00, 0.91, 0.72);
  vec3 tint = h2 < 0.42
    ? mix(warmAmber, warmGold, h2 / 0.42)
    : mix(warmGold, softIvory, (h2 - 0.42) / 0.58);

  float boost = mix(1.05, 1.45, max(isGround, uIsEntry)) * (0.78 + 0.42 * h1);
  // 未亮灯房间也保留极微弱深蓝夜空反射感，亮灯房间透出通透暖光
  vec3 unlitSheen = vec3(0.03, 0.07, 0.12);
  vec3 interiorGlow = mix(unlitSheen, tint * vertGrad * horzVar * boost, lit);
  totalEmissiveRadiance += interiorGlow * uNightMix;
}`
      )
  }
  mat.customProgramCacheKey = () => (isEntry ? 'xiyuan-night-entry-v1' : 'xiyuan-night-glass-v1')
  mat.needsUpdate = true
}

/** 创建柔和径向光晕贴图，用于夜景路灯地面暖光池（0 外部图片依赖） */
function createLampGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2)
  grad.addColorStop(0.0, 'rgba(255, 212, 138, 0.62)')
  grad.addColorStop(0.28, 'rgba(255, 190, 102, 0.30)')
  grad.addColorStop(0.65, 'rgba(255, 168, 76, 0.08)')
  grad.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/** 构建西苑夜景 GPU 实例化路灯群（灯杆 + 暖金灯珠 + 地面柔光池） */
function buildNightStreetlamps(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'xiyuan-night-lamps'
  const count = XIYUAN_STREETLAMPS.length
  const dummy = new THREE.Object3D()

  // 1. 深灰细灯杆
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.15, 5.2, 6)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.7, metalness: 0.3 })
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, count)
  poles.frustumCulled = false

  // 2. 暖金发光灯珠
  const bulbGeo = new THREE.SphereGeometry(0.48, 8, 6)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe0a3 })
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count)
  bulbs.frustumCulled = false

  // 3. 地面暖光晕池（Additive 混合，营造高级沙盘夜景氛围）
  const glowTex = createLampGlowTexture()
  const poolGeo = new THREE.PlaneGeometry(17.0, 17.0)
  poolGeo.rotateX(-Math.PI / 2)
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex ?? undefined,
    color: 0xffc978,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, count)
  pools.frustumCulled = false

  for (let i = 0; i < count; i++) {
    const [ex, sz] = XIYUAN_STREETLAMPS[i]
    dummy.position.set(ex, 2.6, sz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    poles.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, 5.35, sz)
    dummy.updateMatrix()
    bulbs.setMatrixAt(i, dummy.matrix)

    dummy.position.set(ex, 0.25, sz)
    dummy.updateMatrix()
    pools.setMatrixAt(i, dummy.matrix)
  }

  poles.instanceMatrix.needsUpdate = true
  bulbs.instanceMatrix.needsUpdate = true
  pools.instanceMatrix.needsUpdate = true

  group.add(poles, bulbs, pools)
  return group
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
  const nightUniform = { value: darkMode ? 1.0 : 0.0 }
  const skylightMats: THREE.MeshStandardMaterial[] = []

  const scene = new THREE.Scene()
  const camera = new THREE.Camera()
  const rootGroup = new THREE.Group()
  rootGroup.name = 'xiyuan-3d-root'
  scene.add(rootGroup)

  const nightLampsGroup = buildNightStreetlamps()
  nightLampsGroup.visible = darkMode
  rootGroup.add(nightLampsGroup)

  // 光照配置（在模型局部坐标系中：+X 东，+Y 上，+Z 南）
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
    nightUniform.value = isDark ? 1.0 : 0.0
    nightLampsGroup.visible = isDark
    if (isDark) {
      // 高级夜景冷月光基调：克制的深靛蓝环境光 + 清冷银蓝月光主光，衬托建筑温暖内透
      hemiLight.color.setHex(0x6488c4)
      hemiLight.groundColor.setHex(0x162436)
      hemiLight.intensity = 0.78
      sunLight.color.setHex(0x90b4ec)
      sunLight.intensity = 0.62
      fillLight.color.setHex(0x3a5a8c)
      fillLight.intensity = 0.34
      if (renderer) renderer.toneMappingExposure = 1.24
    } else {
      hemiLight.color.setHex(0xf4f9ff)
      hemiLight.groundColor.setHex(0xdce6d9)
      hemiLight.intensity = 1.75
      sunLight.color.setHex(0xfffaf0)
      sunLight.intensity = 1.35
      fillLight.color.setHex(0xdceaff)
      fillLight.intensity = 0.62
      if (renderer) renderer.toneMappingExposure = 1.16
    }
    // 体育馆/游泳馆天窗在夜景透出极克制的微蓝泛光
    for (const sm of skylightMats) {
      sm.emissive.setHex(isDark ? 0x1b4d78 : 0x000000)
      sm.emissiveIntensity = isDark ? 0.48 : 0.0
    }
  }
  applyLighting(darkMode)

  const prepareMountedGroup = (group: THREE.Group) => {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const clonedMats = origMats.map((m) => {
        if (!m) return m
        const std = (m as THREE.MeshStandardMaterial).clone()
        const mName = std.name || ''
        if (isGlassOrEntryMaterial(mName)) {
          const isEntry = /door|entry|curtain/i.test(mName)
          patchMaterialForNightInterior(std, nightUniform, isEntry)
        } else if (isAccentSkylightMaterial(mName)) {
          std.emissive.setHex(darkMode ? 0x1b4d78 : 0x000000)
          std.emissiveIntensity = darkMode ? 0.48 : 0.0
          skylightMats.push(std)
        }
        return std
      })
      mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0]
    })
  }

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
        prepareMountedGroup(group)
        group.position.set(item.eastM, 0, item.southM)
        group.rotation.set(0, (item.rotYDeg * Math.PI) / 180, 0)
        if (item.scale && item.scale !== 1) {
          group.scale.setScalar(item.scale)
        }
        rootGroup.add(group)
        if (item.id.startsWith('w-')) loadedIds.push(item.id)
      }
      if (restResult) {
        prepareMountedGroup(restResult)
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
      renderer.toneMappingExposure = darkMode ? 1.24 : 1.16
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
      skylightMats.length = 0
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
      skylightMats.length = 0
    }
  }
}
