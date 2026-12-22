/**
 * Checks land resource defaults, copied node resources, unit conversion, and parent force potential.
 * Run with: node scripts/land-resources.test.mjs
 */
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const { defaultNodeResources, ownForcePotential, resourceForNodeType } = await server.ssrLoadModule('/src/features/land/landModel.js')
  const { fillMissingNodeResources, syncLandRollups } = await server.ssrLoadModule('/src/features/land/landPotential.js')
  const { landUnitResourcesChecked } = await server.ssrLoadModule('/src/features/admin/nodeTypeForm.js')
  const { toMetres, fromMetres, toMps, fromMps } = await server.ssrLoadModule('/src/shared/lib/units.js')

  const forceServices = [{ id: 1, label: 'Air' }, { id: 2, label: 'Land' }]

  assert.equal(landUnitResourcesChecked({ properties: {} }, forceServices), true)
  assert.equal(landUnitResourcesChecked({ properties: { services: [1, 2] } }, forceServices), true)
  assert.equal(landUnitResourcesChecked({ properties: { services: [1] } }, forceServices), false)
  assert.equal(landUnitResourcesChecked({ properties: { services: [2], landUnitResources: false } }, forceServices), false)

  const defaults = defaultNodeResources(8)
  assert.equal(defaults.detectionRangeM, 0)
  assert.equal(defaults.detectionRangeUnit, 'KM')
  assert.equal(defaults.speedDayUnit, 'KMH')
  assert.equal(defaults.forcePotentialExtra, 0)
  assert.deepEqual(defaults.weapons, [])
  assert.equal(resourceForNodeType({ nodeTypeResources: [] }, 8).nodeTypeId, 8)

  const arsenal = { weapons: [{ id: 'w1', props: { potential: 10 } }] }
  assert.equal(ownForcePotential({ weapons: [{ weaponId: 'w1', quantity: 3 }], forcePotentialExtra: 2 }, arsenal), 32)

  assert.equal(toMetres(2, 'KM'), 2000)
  assert.equal(Number(fromMetres(2000, 'M')), 2000)
  assert.equal(Number(fromMetres(1609.344, 'MI')), 1)
  assert.equal(Number(fromMetres(1852, 'NMI')), 1)
  assert.equal(toMps(36, 'KMH'), 10)
  assert.equal(Number(fromMps(10, 'KMH')), 36)

  const types = new Map([
    [1, { id: 1, code: 'DIVISION', properties: {} }],
    [2, { id: 2, code: 'BRIGADE', properties: {} }],
    [3, { id: 3, code: 'AIR', properties: { services: [1] } }],
  ])
  const standard = {
    '1': { land: { nodeTypeResources: [{ nodeTypeId: 1, forcePotentialExtra: 8, detectionRangeM: 2000 }] } },
  }
  const copied = fillMissingNodeResources([{ id: 'x', nodeTypeId: 1, homeSideId: 1 }], types, forceServices, standard, 1)
  assert.equal(copied[0].landResources.forcePotentialExtra, 8)
  assert.equal(copied[0].landResources.detectionRangeM, 2000)

  const kept = fillMissingNodeResources(
    [{ id: 'x', nodeTypeId: 1, homeSideId: 1, landResources: { ...defaultNodeResources(1), forcePotentialExtra: 1 } }],
    types,
    forceServices,
    standard,
    1,
  )
  assert.equal(kept[0].landResources.forcePotentialExtra, 1)

  const nodes = [
    { id: 'division', nodeTypeId: 1, parentId: null, landResources: { ...defaultNodeResources(1), forcePotentialExtra: 3 } },
    { id: 'air', nodeTypeId: 3, parentId: 'division', potential: 99 },
    {
      id: 'brigade',
      nodeTypeId: 2,
      parentId: 'air',
      landResources: { ...defaultNodeResources(2), forcePotentialExtra: 4, weapons: [{ weaponId: 'w1', quantity: 2 }] },
    },
    { id: 'child', nodeTypeId: 2, parentId: 'brigade', landResources: { ...defaultNodeResources(2), forcePotentialExtra: 5 } },
  ]
  const rolled = syncLandRollups(nodes, null, arsenal, types, { forceServices })
  const potential = Object.fromEntries(rolled.map((node) => [node.id, node.potential]))
  assert.equal(potential.child, 5)
  assert.equal(potential.brigade, 29)
  assert.equal(potential.division, 32)
  assert.equal(potential.air, 99)

  console.log('Land resource checks passed.')
} finally {
  await server.close()
}
