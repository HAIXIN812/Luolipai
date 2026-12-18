import type { Feature, FeatureCollection, LineString, Polygon } from 'geojson'
import type { CampusData, MapCampusId } from './campus-map'

export type ElevatedKind =
  | 'overpass-deck'
  | 'overpass-rail'
  | 'overpass-pier'
  | 'overpass-stair'
  | 'bridge-deck'
  | 'bridge-rail'
  | 'corridor'

export type ElevatedProps = {
  kind: ElevatedKind
  base: number
  height: number
}

export type SportsPadProps = {
  kind: 'track-pad' | 'court-pad'
}

export type SportsLineProps = {
  kind: 'track-lane' | 'pitch-line' | 'court-line'
}

export type RoadLabelAnchor = {
  id: string
  name: string
  center: [number, number]
  major?: boolean
}

export type CampusMapDetails = {
  sportsPads: FeatureCollection<Polygon, SportsPadProps>
  sportsLines: FeatureCollection<LineString, SportsLineProps>
  elevated: FeatureCollection<Polygon, ElevatedProps>
  roadLabels: RoadLabelAnchor[]
}

const DEG_LAT_M = 110540
const DEG_LON_M = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180)

/** 将局部平面米坐标 (xM, yM) 绕原点旋转 angleRad 后转回 WGS-84 经纬度 */
function toGeo(origin: [number, number], xM: number, yM: number, angleRad: number): [number, number] {
  const c = Math.cos(angleRad)
  const s = Math.sin(angleRad)
  const rx = xM * c - yM * s
  const ry = xM * s + yM * c
  return [
    +(origin[0] + rx / DEG_LON_M(origin[1])).toFixed(6),
    +(origin[1] + ry / DEG_LAT_M).toFixed(6)
  ]
}

function rectRing(origin: [number, number], cx: number, cy: number, w: number, h: number, angleRad: number): [number, number][] {
  const hw = w / 2
  const hh = h / 2
  return [
    toGeo(origin, cx - hw, cy - hh, angleRad),
    toGeo(origin, cx + hw, cy - hh, angleRad),
    toGeo(origin, cx + hw, cy + hh, angleRad),
    toGeo(origin, cx - hw, cy + hh, angleRad),
    toGeo(origin, cx - hw, cy - hh, angleRad)
  ]
}

function arcLine(
  origin: [number, number],
  cx: number,
  cy: number,
  r: number,
  startRad: number,
  endRad: number,
  angleRad: number,
  segments = 20
): [number, number][] {
  const pts: [number, number][] = []
  for (let i = 0; i <= segments; i++) {
    const t = startRad + ((endRad - startRad) * i) / segments
    pts.push(toGeo(origin, cx + Math.cos(t) * r, cy + Math.sin(t) * r, angleRad))
  }
  return pts
}

function ovalRing(origin: [number, number], halfW: number, halfStraight: number, angleRad: number, segs = 16): [number, number][] {
  const pts: [number, number][] = []
  // 顶部半圆（y = +halfStraight）
  for (let i = 0; i <= segs; i++) {
    const t = (Math.PI * i) / segs
    pts.push(toGeo(origin, Math.cos(t) * halfW, halfStraight + Math.sin(t) * halfW, angleRad))
  }
  // 底部半圆（y = -halfStraight）
  for (let i = 0; i <= segs; i++) {
    const t = Math.PI + (Math.PI * i) / segs
    pts.push(toGeo(origin, Math.cos(t) * halfW, -halfStraight + Math.sin(t) * halfW, angleRad))
  }
  pts.push(pts[0])
  return pts
}

/** 拟合多边形的主轴外接矩形，返回 (center, widthM <= lengthM, angleRad 使 Y 轴沿长边) */
function fitOrientedBox(ring: number[][]): {
  center: [number, number]
  widthM: number
  lengthM: number
  angleRad: number
} | null {
  if (ring.length < 4) return null
  const n = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    ? ring.length - 1
    : ring.length
  if (n < 3) return null

  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) {
    sx += ring[i][0]
    sy += ring[i][1]
  }
  const ref: [number, number] = [sx / n, sy / n]
  const lonM = DEG_LON_M(ref[1])

  // 找最长边确定主方向
  let bestLen = -1
  let bestAngle = 0
  for (let i = 0; i < n; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % n]
    const dx = (b[0] - a[0]) * lonM
    const dy = (b[1] - a[1]) * DEG_LAT_M
    const d = Math.hypot(dx, dy)
    if (d > bestLen) {
      bestLen = d
      bestAngle = Math.atan2(dy, dx)
    }
  }

  // 旋转坐标系使 Y 轴沿最长边方向：angleRad = bestAngle - PI/2
  const angleRad = bestAngle - Math.PI / 2
  const c = Math.cos(-angleRad)
  const s = Math.sin(-angleRad)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (let i = 0; i < n; i++) {
    const dx = (ring[i][0] - ref[0]) * lonM
    const dy = (ring[i][1] - ref[1]) * DEG_LAT_M
    const lx = dx * c - dy * s
    const ly = dx * s + dy * c
    if (lx < minX) minX = lx
    if (lx > maxX) maxX = lx
    if (ly < minY) minY = ly
    if (ly > maxY) maxY = ly
  }

  const w = maxX - minX
  const h = maxY - minY
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  const center = toGeo(ref, midX, midY, angleRad)

  if (w > h) {
    return { center, widthM: h, lengthM: w, angleRad: angleRad + Math.PI / 2 }
  }
  return { center, widthM: w, lengthM: h, angleRad }
}

function pushLine(
  out: Feature<LineString, SportsLineProps>[],
  coords: [number, number][],
  kind: SportsLineProps['kind']
) {
  out.push({
    type: 'Feature',
    properties: { kind },
    geometry: { type: 'LineString', coordinates: coords }
  })
}

function addSoccerAndTrack(
  center: [number, number],
  widthM: number,
  lengthM: number,
  angleRad: number,
  pads: Feature<Polygon, SportsPadProps>[],
  lines: Feature<LineString, SportsLineProps>[],
  includeTrackPad: boolean
) {
  const pw = Math.min(widthM * 0.88, 68)
  const pl = Math.min(lengthM * 0.88, 105)
  const hw = pw / 2
  const hl = pl / 2

  // 1. 多道环形田径跑道线（4 道同心椭圆形跑道，复刻高德精细视觉）
  const trackStraight = hl * 0.86
  if (includeTrackPad) {
    pads.push({
      type: 'Feature',
      properties: { kind: 'track-pad' },
      geometry: { type: 'Polygon', coordinates: [ovalRing(center, hw + 13.5, trackStraight, angleRad, 18)] }
    })
  }
  for (const offset of [2.4, 5.4, 8.4, 11.4]) {
    pushLine(lines, ovalRing(center, hw + offset, trackStraight, angleRad, 18), 'track-lane')
  }

  // 2. 标准足球场边线、中线、中圈
  pushLine(lines, rectRing(center, 0, 0, pw, pl, angleRad), 'pitch-line')
  pushLine(lines, [toGeo(center, -hw, 0, angleRad), toGeo(center, hw, 0, angleRad)], 'pitch-line')
  pushLine(lines, arcLine(center, 0, 0, Math.min(9.15, pw * 0.14), 0, Math.PI * 2, angleRad, 24), 'pitch-line')

  // 3. 南北两端大禁区、小禁区、罚球弧
  const penW = Math.min(40.3, pw * 0.6)
  const penD = Math.min(16.5, pl * 0.165)
  const goalW = Math.min(18.3, pw * 0.28)
  const goalD = Math.min(5.5, pl * 0.058)
  const arcR = Math.min(9.15, pw * 0.13)

  for (const dir of [-1, 1] as const) {
    const goalY = dir * hl
    // 大禁区
    pushLine(lines, [
      toGeo(center, -penW / 2, goalY, angleRad),
      toGeo(center, -penW / 2, goalY - dir * penD, angleRad),
      toGeo(center, penW / 2, goalY - dir * penD, angleRad),
      toGeo(center, penW / 2, goalY, angleRad)
    ], 'pitch-line')
    // 小禁区
    pushLine(lines, [
      toGeo(center, -goalW / 2, goalY, angleRad),
      toGeo(center, -goalW / 2, goalY - dir * goalD, angleRad),
      toGeo(center, goalW / 2, goalY - dir * goalD, angleRad),
      toGeo(center, goalW / 2, goalY, angleRad)
    ], 'pitch-line')
    // 罚球弧
    const spotY = goalY - dir * (penD * 0.67)
    const startA = dir === 1 ? Math.PI + 0.62 : 0.62
    const endA = dir === 1 ? Math.PI * 2 - 0.62 : Math.PI - 0.62
    pushLine(lines, arcLine(center, 0, spotY, arcR, startA, endA, angleRad, 14), 'pitch-line')
  }
}

function addBasketballCourt(
  origin: [number, number],
  cx: number,
  cy: number,
  w: number,
  l: number,
  angleRad: number,
  pads: Feature<Polygon, SportsPadProps>[],
  lines: Feature<LineString, SportsLineProps>[]
) {
  const hw = w / 2
  const hl = l / 2
  pads.push({
    type: 'Feature',
    properties: { kind: 'court-pad' },
    geometry: { type: 'Polygon', coordinates: [rectRing(origin, cx, cy, w, l, angleRad)] }
  })
  // 外框 + 中线 + 中圈
  pushLine(lines, rectRing(origin, cx, cy, w, l, angleRad), 'court-line')
  pushLine(lines, [toGeo(origin, cx - hw, cy, angleRad), toGeo(origin, cx + hw, cy, angleRad)], 'court-line')
  pushLine(lines, arcLine(origin, cx, cy, Math.min(1.8, w * 0.13), 0, Math.PI * 2, angleRad, 16), 'court-line')

  // 两端三秒区 + 罚球圆 + 三分弧
  const keyW = w * 0.34
  const keyD = l * 0.21
  const threeR = Math.min(w * 0.44, l * 0.24)
  for (const dir of [-1, 1] as const) {
    const endY = cy + dir * hl
    pushLine(lines, [
      toGeo(origin, cx - keyW / 2, endY, angleRad),
      toGeo(origin, cx - keyW / 2, endY - dir * keyD, angleRad),
      toGeo(origin, cx + keyW / 2, endY - dir * keyD, angleRad),
      toGeo(origin, cx + keyW / 2, endY, angleRad)
    ], 'court-line')
    const startA = dir === 1 ? Math.PI + 0.18 : 0.18
    const endA = dir === 1 ? Math.PI * 2 - 0.18 : Math.PI - 0.18
    pushLine(lines, arcLine(origin, cx, endY - dir * (l * 0.055), threeR, startA, endA, angleRad, 14), 'court-line')
  }
}

function addVolleyOrTennisCourt(
  origin: [number, number],
  cx: number,
  cy: number,
  w: number,
  l: number,
  angleRad: number,
  pads: Feature<Polygon, SportsPadProps>[],
  lines: Feature<LineString, SportsLineProps>[]
) {
  const hw = w / 2
  const hl = l / 2
  pads.push({
    type: 'Feature',
    properties: { kind: 'court-pad' },
    geometry: { type: 'Polygon', coordinates: [rectRing(origin, cx, cy, w, l, angleRad)] }
  })
  pushLine(lines, rectRing(origin, cx, cy, w, l, angleRad), 'court-line')
  // 中网线 + 两侧发球/进攻线
  pushLine(lines, [toGeo(origin, cx - hw, cy, angleRad), toGeo(origin, cx + hw, cy, angleRad)], 'court-line')
  pushLine(lines, [toGeo(origin, cx - hw, cy - hl * 0.36, angleRad), toGeo(origin, cx + hw, cy - hl * 0.36, angleRad)], 'court-line')
  pushLine(lines, [toGeo(origin, cx - hw, cy + hl * 0.36, angleRad), toGeo(origin, cx + hw, cy + hl * 0.36, angleRad)], 'court-line')
}

function populateCourtCluster(
  center: [number, number],
  widthM: number,
  lengthM: number,
  angleRad: number,
  pads: Feature<Polygon, SportsPadProps>[],
  lines: Feature<LineString, SportsLineProps>[],
  mode: 'basketball' | 'tennis'
) {
  const cw = mode === 'basketball' ? 14.5 : 10.2
  const cl = mode === 'basketball' ? 27.0 : 21.0
  const gap = 3.2
  const usableW = Math.max(cw, widthM - 4)
  const usableL = Math.max(cl, lengthM - 4)

  // 判断沿短边还是长边排布更紧凑
  const colsA = Math.max(1, Math.min(4, Math.floor((usableW + gap) / (cw + gap))))
  const rowsA = Math.max(1, Math.min(3, Math.floor((usableL + gap) / (cl + gap))))
  const colsB = Math.max(1, Math.min(4, Math.floor((usableL + gap) / (cw + gap))))
  const rowsB = Math.max(1, Math.min(3, Math.floor((usableW + gap) / (cl + gap))))

  const rotated = colsB * rowsB > colsA * rowsA
  const cols = rotated ? colsB : colsA
  const rows = rotated ? rowsB : rowsA
  const effAngle = rotated ? angleRad + Math.PI / 2 : angleRad
  const totalW = cols * cw + (cols - 1) * gap
  const totalL = rows * cl + (rows - 1) * gap

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = -totalW / 2 + cw / 2 + c * (cw + gap)
      const cy = -totalL / 2 + cl / 2 + r * (cl + gap)
      if (mode === 'basketball') {
        addBasketballCourt(center, cx, cy, cw, cl, effAngle, pads, lines)
      } else {
        addVolleyOrTennisCourt(center, cx, cy, cw, cl, effAngle, pads, lines)
      }
    }
  }
}

/** 按 OSM 精确测绘的 5 条线段（主桥 w-1033172216 + 南北 4 条阶梯 w-1033172217~2220）重建西苑 3D 人行天桥 */
function buildXiyuanOverpass(data: CampusData): Feature<Polygon, ElevatedProps>[] {
  const out: Feature<Polygon, ElevatedProps>[] = []
  const byId = new Map<string, [number, number][]>()
  for (const feat of data.roads.features) {
    if (feat.geometry.type !== 'LineString') continue
    const id = String(feat.properties?.id || '')
    if (id.startsWith('w-10331722')) {
      byId.set(id, feat.geometry.coordinates as [number, number][])
    }
  }

  const deckLine = byId.get('w-1033172216') ?? [
    [112.366441, 34.664824],
    [112.366218, 34.664295]
  ]
  const a = deckLine[0]
  const b = deckLine[deckLine.length - 1]
  const center: [number, number] = [
    +((a[0] + b[0]) / 2).toFixed(6),
    +((a[1] + b[1]) / 2).toFixed(6)
  ]
  const dx = (b[0] - a[0]) * DEG_LON_M(center[1])
  const dy = (b[1] - a[1]) * DEG_LAT_M
  const span = Math.hypot(dx, dy)
  const angleRad = Math.atan2(dy, dx) - Math.PI / 2

  const deckW = 4.2
  const pushPart = (
    origin: [number, number],
    cx: number,
    cy: number,
    w: number,
    h: number,
    ang: number,
    kind: ElevatedKind,
    base: number,
    height: number
  ) => {
    out.push({
      type: 'Feature',
      properties: { kind, base, height },
      geometry: { type: 'Polygon', coordinates: [rectRing(origin, cx, cy, w, h, ang)] }
    })
  }

  // 主桥悬空桥面、两侧护栏与 3 组桥墩（100% 沿 w-1033172216 实测轴线）
  pushPart(center, 0, 0, deckW, span, angleRad, 'overpass-deck', 4.6, 5.5)
  pushPart(center, -(deckW / 2 - 0.18), 0, 0.36, span, angleRad, 'overpass-rail', 5.5, 6.7)
  pushPart(center, deckW / 2 - 0.18, 0, 0.36, span, angleRad, 'overpass-rail', 5.5, 6.7)
  for (const py of [-span * 0.44, 0, span * 0.44]) {
    pushPart(center, 0, py, 1.4, 1.4, angleRad, 'overpass-pier', 0, 4.7)
  }

  // 南北 4 条实测阶梯匝道（每条沿 OSM 线段分成 4 级逐阶下降至人行道）
  for (const stairId of ['w-1033172217', 'w-1033172218', 'w-1033172219', 'w-1033172220']) {
    const line = byId.get(stairId)
    if (!line || line.length < 2) continue
    const s0 = line[0]
    const s1 = line[line.length - 1]
    const sMid: [number, number] = [+((s0[0] + s1[0]) / 2).toFixed(6), +((s0[1] + s1[1]) / 2).toFixed(6)]
    const sdx = (s1[0] - s0[0]) * DEG_LON_M(sMid[1])
    const sdy = (s1[1] - s0[1]) * DEG_LAT_M
    const sLen = Math.hypot(sdx, sdy)
    if (sLen < 2) continue
    const sAng = Math.atan2(sdy, sdx) - Math.PI / 2
    const steps = 4
    const segLen = sLen / steps
    for (let i = 0; i < steps; i++) {
      const cy = -sLen / 2 + segLen * (i + 0.5)
      const topH = +(4.6 - i * (4.6 / steps)).toFixed(2)
      const baseH = +Math.max(0, topH - 1.25).toFixed(2)
      pushPart(sMid, 0, cy, 2.4, segLen + 0.15, sAng, 'overpass-stair', baseH, topH)
    }
  }

  return out
}

/** 构造开元湖上 3D 桥梁（从 roads.bridge=true 自动生成悬空桥面 + 护栏）与公教连廊 */
function buildKaiyuanElevated(data: CampusData): Feature<Polygon, ElevatedProps>[] {
  const out: Feature<Polygon, ElevatedProps>[] = []
  for (const feat of data.roads.features) {
    if (!feat.properties?.bridge || feat.geometry.type !== 'LineString') continue
    const coords = feat.geometry.coordinates
    if (coords.length < 2) continue
    const a = coords[0]
    const b = coords[coords.length - 1]
    const mid: [number, number] = [+((a[0] + b[0]) / 2).toFixed(6), +((a[1] + b[1]) / 2).toFixed(6)]
    const dx = (b[0] - a[0]) * DEG_LON_M(mid[1])
    const dy = (b[1] - a[1]) * DEG_LAT_M
    const len = Math.hypot(dx, dy)
    if (len < 6) continue
    const angleRad = Math.atan2(dy, dx) - Math.PI / 2
    const deckW = feat.properties.kind === 'path' ? 4.2 : 9.2
    out.push({
      type: 'Feature',
      properties: { kind: 'bridge-deck', base: 1.2, height: 2.2 },
      geometry: { type: 'Polygon', coordinates: [rectRing(mid, 0, 0, deckW, len + 2, angleRad)] }
    })
    for (const side of [-1, 1] as const) {
      out.push({
        type: 'Feature',
        properties: { kind: 'bridge-rail', base: 2.2, height: 3.1 },
        geometry: { type: 'Polygon', coordinates: [rectRing(mid, side * (deckW / 2 - 0.2), 0, 0.4, len + 2, angleRad)] }
      })
    }
  }

  // 公教连廊真 3D 悬空廊道
  const corridor = data.buildings.features.find((f) => f.properties.id === 'gongjiao-corridor')
  if (corridor && corridor.geometry.type === 'Polygon') {
    out.push({
      type: 'Feature',
      properties: { kind: 'corridor', base: 4.2, height: 8.6 },
      geometry: corridor.geometry
    })
  }
  return out
}

const ROAD_LABELS_BY_CAMPUS: Record<MapCampusId, RoadLabelAnchor[]> = {
  kaiyuan: [
    { id: 'rl-ky-kaiyuan', name: '开元大道', center: [112.4152, 34.6114], major: true },
    { id: 'rl-ky-mudan', name: '牡丹大道', center: [112.4235, 34.6089], major: true },
    { id: 'rl-ky-zhoushan', name: '周山大道', center: [112.4063, 34.6022], major: true },
    { id: 'rl-ky-guanlin', name: '关林路', center: [112.4162, 34.5958], major: true },
    { id: 'rl-ky-boxue', name: '博学路', center: [112.4153, 34.6077] },
    { id: 'rl-ky-mingde', name: '明德路', center: [112.4198, 34.6042] },
    { id: 'rl-ky-rixin', name: '日新路', center: [112.4139, 34.5984] },
    { id: 'rl-ky-ziqiang', name: '自强路', center: [112.4083, 34.6041] }
  ],
  xiyuan: [
    { id: 'rl-xy-xiyuan', name: '西苑路', center: [112.3676, 34.66435], major: true },
    { id: 'rl-xy-lianmeng', name: '联盟路', center: [112.3672, 34.65945], major: true },
    { id: 'rl-xy-zhengzhou', name: '郑州路', center: [112.36475, 34.6656], major: true },
    { id: 'rl-xy-zhengqing', name: '郑青路', center: [112.3669, 34.66745] },
    { id: 'rl-xy-qingdian', name: '青滇路', center: [112.36845, 34.6658] },
    { id: 'rl-xy-qiushi', name: '求是路', center: [112.36655, 34.66235] },
    { id: 'rl-xy-zhishan', name: '至善路', center: [112.36835, 34.6623] },
    { id: 'rl-xy-yulan', name: '玉兰路', center: [112.3681, 34.66325] }
  ]
}

const detailsCache = new Map<MapCampusId, CampusMapDetails>()

/** 为指定校区生成程序化精细球场/跑道矢量标线、真 3D 悬空天桥/桥梁与离线中文路名 */
export function getCampusMapDetails(campusId: MapCampusId, data: CampusData): CampusMapDetails {
  const hit = detailsCache.get(campusId)
  if (hit) return hit

  const pads: Feature<Polygon, SportsPadProps>[] = []
  const lines: Feature<LineString, SportsLineProps>[] = []

  for (const feat of data.green.features) {
    if (feat.geometry.type !== 'Polygon') continue
    const kind = String(feat.properties?.kind || '')
    if (kind !== 'pitch' && kind !== 'stadium') continue
    const ring = feat.geometry.coordinates[0]
    const box = fitOrientedBox(ring)
    if (!box) continue

    const isForceBasketball = campusId === 'xiyuan' && feat.properties?.id === 'w-370032526'
    if (kind === 'pitch' && !isForceBasketball && box.lengthM >= 80 && box.widthM >= 50) {
      // 标准足球场 + 环形跑道（西苑南院操场补全外圈跑道底面）
      const needsTrackPad = campusId === 'xiyuan' && feat.properties?.id === 'w-370032529'
      addSoccerAndTrack(box.center, box.widthM, box.lengthM, box.angleRad, pads, lines, needsTrackPad)
    } else if (box.lengthM >= 22 && box.widthM >= 14) {
      // 篮球场 / 网球排球场群
      const isTennis =
        feat.properties?.id === 'w-1572173721' ||
        feat.properties?.id === 'w-367038570'
      populateCourtCluster(
        box.center,
        box.widthM,
        box.lengthM,
        box.angleRad,
        pads,
        lines,
        isTennis ? 'tennis' : 'basketball'
      )
    }
  }

  if (campusId === 'xiyuan') {
    // 补绘南院食堂东侧、3 号楼南侧、1 号公寓北侧的实景篮球场群
    populateCourtCluster(
      [112.36736, 34.66163],
      58,
      50,
      (-18.5 * Math.PI) / 180,
      pads,
      lines,
      'basketball'
    )
  }

  const elevatedFeatures =
    campusId === 'xiyuan' ? buildXiyuanOverpass(data) : buildKaiyuanElevated(data)

  const result: CampusMapDetails = {
    sportsPads: { type: 'FeatureCollection', features: pads },
    sportsLines: { type: 'FeatureCollection', features: lines },
    elevated: { type: 'FeatureCollection', features: elevatedFeatures },
    roadLabels: ROAD_LABELS_BY_CAMPUS[campusId]
  }
  detailsCache.set(campusId, result)
  return result
}
