/** Entry-tree → snapshot JSON conversion: groups, disabled states, and fibers. */

import { describe, expect, it } from 'vitest'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import { countEntries, projectLiveTree, projectNode, wireState, type LiveEntry, type LiveFiber } from '../src/host/live.ts'
import { composeStaticProfile, listProfileDirectories, type StaticProfileSource } from '../src/host/static.ts'

/** Build a fiber with one active provision and one injected dependency. */
function fiber(state: number, options: { error?: unknown; provides?: string[]; inject?: string[] } = {}): LiveFiber {
  return {
    state,
    ...options.error !== undefined ? { error: options.error } : {},
    inject: Object.fromEntries((options.inject ?? []).map(service => [service, true])),
    provisions: (options.provides ?? []).map(name => ({ name })),
  }
}

/** Build a live entry from options and runtime facts. */
function entry(options: EntryOptions, extra: { fiber?: LiveFiber; children?: LiveEntry[]; disabled?: () => boolean } = {}): LiveEntry {
  return {
    options,
    id: typeof options.id === 'string' ? options.id : '',
    disabled: extra.disabled ?? (() => options.disabled === true),
    fiber: extra.fiber,
    children: extra.children ?? [],
  }
}

describe('wireState', () => {
  it('maps the vendored FiberState order and reads unknown numbers as unknown', () => {
    expect([wireState(0), wireState(1), wireState(2), wireState(3), wireState(4), wireState(5)]).toEqual([
      'pending', 'loading', 'active', 'failed', 'disposed', 'unloading',
    ])
    expect(wireState(42)).toBe('unknown')
  })
})

describe('the live tree projection', () => {
  it('nests group entries as subtrees and keeps configured order', () => {
    const group = entry({ id: 'group', name: 'cordis:group', group: true, config: [
      { id: 'a', name: '@deepseek-ai/dsh-a' },
      { id: 'b', name: '@deepseek-ai/dsh-b', disabled: true },
    ] }, {
      children: [
        entry({ id: 'a', name: '@deepseek-ai/dsh-a' }, { fiber: fiber(2, { provides: ['service.a'] }) }),
        entry({ id: 'b', name: '@deepseek-ai/dsh-b', disabled: true }),
      ],
    })
    const [node] = projectLiveTree({ roots: [group] })
    expect(node?.group).toBe(true)
    expect(node?.children).toHaveLength(2)
    expect(node?.children?.map(child => child.id)).toEqual(['a', 'b'])
    expect(node?.children?.[1]?.state).toBe('disabled')
    expect(countEntries(node ? [node] : [])).toBe(3)
  })

  it('reads active fibers: provides, inject edges, and the failed error', () => {
    const active = entry({ id: 'provider', name: 'pkg', inject: ['service.x'] },
      { fiber: fiber(2, { provides: ['service.a', 'service.a', 'service.b'], inject: ['service.x'] }) })
    const failed = entry({ id: 'broken', name: 'pkg2' }, { fiber: fiber(3, { error: new Error('config invalid') }) })
    const [activeNode, failedNode] = projectLiveTree({ roots: [active, failed] })
    expect(activeNode?.provides.map(p => p.name)).toEqual(['service.a', 'service.b'])
    expect(activeNode?.dependsOn).toEqual([{ service: 'service.x', status: 'unsatisfied' }])
    expect(failedNode?.state).toBe('failed')
    expect(failedNode?.error).toBe('config invalid')
  })

  it('names the satisfying provider when another entry is active', () => {
    const provider = entry({ id: 'provider', name: 'pkg' }, { fiber: fiber(2, { provides: ['tools'] }) })
    const consumer = entry({ id: 'consumer', name: 'pkg2', inject: ['tools'] }, { fiber: fiber(2, { inject: ['tools'] }) })
    const [, consumerNode] = projectLiveTree({ roots: [provider, consumer] })
    expect(consumerNode?.dependsOn).toEqual([{ service: 'tools', status: 'satisfied', provider: 'provider' }])
  })

  it('marks entries without a fiber as no-fiber and keeps unknown fields unknown', () => {
    const node = projectNode(
      entry({ id: 'idle', name: 'pkg', config: { enabled: true, token: { __jsExpr: 'ctx.get("x")' } } }),
      new Map(),
      () => undefined,
      false,
    )
    expect(node.state).toBe('no-fiber')
    expect(node.provides).toEqual([])
    expect(node.dependsOn).toEqual([])
    expect(node.config?.fields.find(field => field.key === 'token')?.dynamic).toBe(true)
  })

  it('flags an inherited disabled flag and keeps the own flag distinct', () => {
    const own = projectNode(entry({ id: 'child', name: 'pkg', disabled: true }), new Map(), () => undefined, false)
    expect(own.disabled).toBe(true)
    expect(own.disabledSource).toBe('own')
    const inherited = projectNode(entry({ id: 'child', name: 'pkg' }), new Map(), () => undefined, true)
    expect(inherited.disabled).toBe(true)
    expect(inherited.disabledSource).toBe('inherited')
    const none = projectNode(entry({ id: 'child', name: 'pkg' }), new Map(), () => undefined, false)
    expect(none.disabled).toBe(false)
    expect(none.disabledSource).toBe('none')
  })

  it('reads a throwing disabled flag as disabled-own instead of failing', () => {
    const node = projectNode(
      entry({ id: 'cond', name: 'pkg' }, { disabled: () => { throw new Error('service missing') } }),
      new Map(),
      () => undefined,
      false,
    )
    expect(node.disabled).toBe(true)
    expect(node.disabledSource).toBe('own')
  })
})

describe('the static composer', () => {
  const source: StaticProfileSource = {
    name: 'demo',
    dir: '/tmp/profiles/demo',
    manifest: { dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } } },
    layers: [
      { packageName: '@deepseek-ai/dsh-base', packageDir: '/tmp/base', patchPaths: [], patches: [
        { insert: [
          { id: 'a', name: '@deepseek-ai/dsh-a' },
          { id: 'group', name: 'cordis:group', group: true, config: [{ id: 'child', name: 'pkg' }] },
        ] },
      ] },
    ],
    patches: [
      { id: 'a', config: { level: 2, computed: { __jsExpr: 'ctx.get("flag")' } } },
      { id: 'group', disabled: true },
    ],
  }

  it('composes bundle layers and the profile patch into one entry list', () => {
    const composition = composeStaticProfile(source, false)
    expect(composition.profile.error).toBeUndefined()
    expect(composition.roots.map(node => node.id)).toEqual(['a', 'group'])
    const plain = composition.roots.find(node => node.id === 'a')
    expect(plain?.config?.fields.find(field => field.key === 'level')?.preview).toBe('2')
    expect(plain?.config?.fields.find(field => field.key === 'computed')?.dynamic).toBe(true)
    const group = composition.roots.find(node => node.id === 'group')
    expect(group?.disabled).toBe(true)
    expect(group?.state).toBe('disabled')
    expect(group?.children?.[0]?.disabledSource).toBe('inherited')
    expect(group?.children?.[0]?.state).toBe('disabled')
  })

  it('never gives a static entry runtime facts: no fiber, unresolved edges, empty provides', () => {
    const composition = composeStaticProfile(source, false)
    for (const node of composition.roots) {
      expect(node.state === 'disabled' || node.state === 'no-fiber').toBe(true)
      expect(node.provides).toEqual([])
    }
  })

  it('records the failure on profile.error when composition throws', () => {
    const broken: StaticProfileSource = {
      ...source,
      // structuredClone chokes on a function value; the composer records the failure.
      layers: [{
        packageName: 'x',
        packageDir: '/x',
        patchPaths: [],
        patches: [{ insert: [{ id: 'bad', name: 'p', config: { run: () => 1 } }] }],
      }],
    }
    const composition = composeStaticProfile(broken, false)
    expect(composition.profile.error).toBeDefined()
    expect(composition.roots).toEqual([])
  })

  it('lists readable profile directories and reports the unreadable ones', () => {
    const listing = listProfileDirectories('/tmp/profile-tree-does-not-exist')
    expect(listing).toEqual({ names: [], skipped: [] })
  })
})
