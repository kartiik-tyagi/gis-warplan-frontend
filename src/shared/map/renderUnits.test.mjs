import assert from 'node:assert/strict'
import test from 'node:test'
import { composePaintJobs } from './renderUnits.js'
import { applyFilterVisibility } from './filterVisibility.js'

test('each visible layer is its own paint job', () => {
  const jobs = composePaintJobs([
    {
      id: 'group:world',
      kind: 'group',
      visible: true,
      renderMode: 'group',
      members: [
        { id: 'roads', layers: 'sf:roads', visible: true, wmsUrl: 'http://gs/wms', wmtsUrl: 'http://gs/wmts' },
        { id: 'countries', layers: 'ne:countries', visible: true },
      ],
    },
  ], 6, null)
  assert.equal(jobs.length, 2)
  assert.deepEqual(jobs.map((job) => job.layers).sort(), ['ne:countries', 'sf:roads'])
  assert.equal(jobs.every((job) => !job.layers.includes(',')), true)
})

test('filtered layers keep their own CQL', () => {
  const jobs = composePaintJobs([
    { id: 'roads', layers: 'sf:roads', visible: true, cqlFilter: "name = 'Main'", visible: true },
  ], 8, null)
  assert.equal(jobs[0].cqlFilter, "name = 'Main'")
})

test('saved visibility keeps member defaults for new members', () => {
  const filters = applyFilterVisibility([
    {
      id: 'group:world',
      kind: 'group',
      visible: true,
      members: [
        { id: 'roads', visible: false },
        { id: 'new-layer', visible: true },
      ],
    },
  ], {
    items: [{ id: 'group:world', visible: true, renderMode: 'members', members: [{ id: 'roads', visible: true }] }],
  })
  assert.equal(filters[0].members.find((member) => member.id === 'roads').visible, true)
  assert.equal(filters[0].members.find((member) => member.id === 'new-layer').visible, true)
})
