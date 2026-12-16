import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expression, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { KAIYUAN_CAMPUS, XIYUAN_CAMPUS } from '../src/campus-map.ts'
import { buildCampus3DGeometry, buildCampus3DStyle } from '../src/components/campus-3d-style.ts'

const landmarks = {
  kaiyuan: [
    '图书馆', '开元会议中心', '体育馆', '博园', '公教1教学楼', '公教2教学楼', '公教3教学楼', '公教4教学楼', '公教5教学楼',
    '工科1号楼', '工科2号楼', '工科3号楼', '工科4号楼', '工科5号楼', '工科6号楼', '文科1号楼', '文科2号楼',
    '致远楼', '农医教学楼'
  ],
  xiyuan: [
    '3号楼', '2号楼', '1号楼', '10号楼', '9号楼', '4号楼', '5号楼', '图书馆', '体育馆', '科大游泳馆',
    '南九音乐厅', '南院食堂（南苑餐厅）', '北苑餐厅', '中国轴承陈列馆'
  ]
}

function checkGeometry({ geometry, properties: { id, base, height } }) {
  assert.ok(Number.isFinite(base) && Number.isFinite(height) && base >= 0 && base < height, `Elevation for ${id}`)
  assert.ok(['Polygon', 'MultiPolygon'].includes(geometry.type))
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  assert.ok(polygons.length, `Polygon count for ${id}`)
  let vertices = 0
  for (const polygon of polygons) {
    assert.ok(polygon.length, `Ring count for ${id}`)
    for (const ring of polygon) {
      assert.ok(ring.length >= 4, `Ring length for ${id}`)
      assert.strictEqual(ring[0], ring.at(-1), `Ring closure for ${id}`)
      assert.ok(ring.every((point) => point.length === 2 && point.every(Number.isFinite)), `Coordinates for ${id}`)
      const [x, y] = ring[0]
      let area = 0
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1]
        const [bx, by] = ring[i]
        assert.ok(ax !== bx || ay !== by, `Nonzero edge for ${id}`)
        area += (ax - x) * (by - y) - (bx - x) * (ay - y)
      }
      assert.ok(Math.abs(area) > 0, `Nonzero area for ${id}`)
      vertices += ring.length
    }
  }
  return vertices
}

function compilePaint(layer, property) {
  const result = expression.createPropertyExpression(layer.paint[property],
    `${layer.id}.paint.${property}`, latest['paint_fill-extrusion'][property])
  assert.equal(result.result, 'success', `${layer.id} ${property}`)
  return result.value
}

for (const campus of [KAIYUAN_CAMPUS, XIYUAN_CAMPUS]) {
  const original = structuredClone(campus)
  const buildings = new Map(campus.buildings.features.map((feature) => [feature.properties.id, feature.properties]))
  const geometry = buildCampus3DGeometry(campus)

  test(`${campus.campusId} landmark geometry and vertex budget`, (t) => {
    assert.strictEqual(buildCampus3DGeometry({ ...campus }), geometry)
    for (const key of ['podiums', 'upperTiers', 'roofAccents']) {
      const names = geometry[key].features.map(({ properties }) => buildings.get(properties.id)?.name)
      assert.deepEqual(names.sort(), [...landmarks[campus.campusId]].sort(), key)
    }
    assert.equal(geometry.buildingShadows.features.length, buildings.size)
    const vertices = Object.values(geometry).flatMap(({ features }) => features)
      .reduce((sum, feature) => sum + checkGeometry(feature), 0)
    assert.ok(vertices < 4000, `${campus.campusId} generated ${vertices} vertices`)
    t.diagnostic(`${vertices} generated vertices including contact shadows`)
    assert.deepEqual(campus, original)
  })

  const light = buildCampus3DStyle(false, campus)
  const dark = buildCampus3DStyle(true, campus)
  assert.strictEqual(light.sources.buildings.data, dark.sources.buildings.data)
  assert.strictEqual(light.sources.roofs.data, dark.sources.roofs.data)
  assert.notDeepEqual(light.light, dark.light)
  assert.notDeepEqual(light.layers.find(({ id }) => id === 'campus-ground').paint,
    dark.layers.find(({ id }) => id === 'campus-ground').paint)

  for (const [mode, style] of [['light', light], ['dark', dark]]) {
    test(`${campus.campusId} ${mode} MapLibre style and selection`, () => {
      assert.deepEqual(validateStyleMin(style).map(({ message }) => message), [])
      const layers = new Map(style.layers.map((layer) => [layer.id, layer]))
      assert.equal(layers.size, style.layers.length)
      for (const id of ['building-selected-halo', 'building-selected-outline']) {
        assert.equal(layers.get(id)?.source, 'buildings', id)
      }
      for (const id of ['water-areas', 'water-shallows', 'shoreline', 'sport-outline', 'building-contact-shadow',
        'roads-path', 'roads-path-casing', 'roads-campus', 'roads-campus-casing', 'roads-major', 'roads-major-casing']) {
        assert.ok(layers.has(id), id)
      }
      const extrusionLayers = [
        ['buildings-3d', 'buildings'], ['building-roofs', 'roofs'],
        ['landmarks-upper-tier', 'roofs'], ['landmarks-crown', 'roofs']
      ]
      const colors = new Map()
      for (const [id, source] of extrusionLayers) {
        const layer = layers.get(id)
        assert.equal(layer?.type, 'fill-extrusion', id)
        assert.equal(layer.source, source, id)
        assert.equal(style.sources[layer.source].promoteId, 'id', id)
        colors.set(id, compilePaint(layer, 'fill-extrusion-color'))
      }

      const roofParts = new Map()
      for (const roof of style.sources.roofs.data.features) {
        const { id, part, base, height } = roof.properties
        assert.ok(buildings.has(id), `Selectable roof id ${id}`)
        assert.ok(base < height, `Roof elevation for ${id}`)
        const parts = roofParts.get(id) ?? new Map()
        parts.set(part, roof)
        roofParts.set(id, parts)
      }
      const walls = new Map(style.sources.buildings.data.features.map((feature) => [feature.properties.id, feature]))
      const opacity = compilePaint(layers.get('building-roofs'), 'fill-extrusion-opacity')
      const globals = { zoom: 17 }
      for (const { properties: { id } } of geometry.upperTiers.features) {
        const parts = roofParts.get(id)
        const wall = walls.get(id)
        const podium = parts.get('podium')
        const parapet = parts.get('parapet')
        const tier = parts.get('upper-tier')
        const crown = parts.get('crown')
        assert.equal(podium.properties.height, wall.properties.base)
        assert.equal(wall.properties.height, parapet.properties.base)
        assert.equal(parapet.properties.height, tier.properties.base)
        assert.equal(tier.properties.height, crown.properties.base)

        for (const [layerId, feature] of [
          ['buildings-3d', wall], ['building-roofs', podium], ['building-roofs', parapet],
          ['landmarks-upper-tier', tier], ['landmarks-crown', crown]
        ]) {
          const paint = colors.get(layerId)
          const sample = { type: 3, id, properties: feature.properties }
          assert.notDeepEqual(paint.evaluate(globals, sample, { selected: true }),
            paint.evaluate(globals, sample, { selected: false }), `${layerId} selection for ${id}`)
        }
        assert.equal(opacity.evaluate(globals, parapet), 1)
        assert.equal(opacity.evaluate(globals, tier), 0)
        assert.equal(opacity.evaluate(globals, crown), 0)
      }
      assert.deepEqual(campus, original)
    })
  }
}
