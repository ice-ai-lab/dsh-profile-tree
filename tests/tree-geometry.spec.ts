/** Tree geometry: flatten positions rows, links connect parents to children. */

import { describe, expect, it } from 'vitest'
import { flatten, linksOf, ROW } from '../src/client/tree-geometry.ts'
import { catalogOf, profileOf } from './fixtures.ts'
import type { SnapshotNode } from '../src/shared/snapshot.ts'

describe('flatten', () => {
  it('positions every visible row at the stable pitch and indents by depth', () => {
    const desktop = profileOf(catalogOf(), 'desktop')
    if (desktop === null) throw new Error('fixture missing')
    const rows = flatten(desktop.roots, 'all')
    expect(rows.map(row => row.node.id)).toEqual(['tools', 'group', 'group:child', 'broken'])
    expect(rows.map(row => row.depth)).toEqual([0, 0, 1, 0])
    const pitch = ROW.height + ROW.gap
    expect(rows.map(row => row.top)).toEqual([pitch * 0 + ROW.height / 2, pitch * 1 + ROW.height / 2, pitch * 2 + ROW.height / 2, pitch * 3 + ROW.height / 2])
  })

  it('drops rows the filter hides, keeping a matching descendant with its ancestors', () => {
    const desktop = profileOf(catalogOf(), 'desktop')
    if (desktop === null) throw new Error('fixture missing')
    const rows = flatten(desktop.roots, 'disabled')
    // 'group' matches disabled itself; 'group:child' matches inherited-disabled state.
    expect(rows.map(row => row.node.id)).toEqual(['group', 'group:child'])
    const failed = flatten(desktop.roots, 'failed')
    expect(failed.map(row => row.node.id)).toEqual(['broken'])
  })
})

describe('linksOf', () => {
  it('connects each child to its parent with monotonically ordered geometry', () => {
    const desktop = profileOf(catalogOf(), 'desktop')
    if (desktop === null) throw new Error('fixture missing')
    const rows = flatten(desktop.roots, 'all')
    const links = linksOf(rows)
    expect(links.map(link => link.key)).toEqual(['group->group:child'])
    const link = links[0]
    if (link === undefined) return
    // Child sits deeper and lower than its parent: the connector travels
    // right and down.
    expect(link.x2).toBeGreaterThan(link.x1)
    expect(link.y2).toBeGreaterThan(link.y1)
  })

  it('emits no links for top-level rows or filtered-out parents', () => {
    const desktop = profileOf(catalogOf(), 'desktop')
    if (desktop === null) throw new Error('fixture missing')
    const rows = flatten(desktop.roots, 'failed')
    // Only 'broken' (top-level) survives: no parent to link from.
    expect(linksOf(rows)).toEqual([])
  })

  it('emits no links when ids carry no parent prefix', () => {
    const roots: SnapshotNode[] = [{
      id: 'plain',
      module: { name: 'm' },
      group: false,
      disabled: false,
      disabledSource: 'none',
      state: 'active',
      inject: {},
      provides: [],
      dependsOn: [],
    }]
    expect(linksOf(flatten(roots, 'all'))).toEqual([])
  })
})
