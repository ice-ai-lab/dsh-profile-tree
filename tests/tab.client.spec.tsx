// @vitest-environment jsdom
/** Sidebar tab registration and HMR safety: unload removes every contribution. */

import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SidebarRightTabRegistry } from '@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tab-registry.ts'
import { apply, inject, TAB_ID } from '../src/client/index.ts'
import { dictionaries, en, zh } from '../src/client/locales.ts'
import { Panel } from '../src/client/Panel.tsx'
import { catalogOf } from './fixtures.ts'
import { nodeVisible, snapshotOf } from '../src/client/store.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Tag: () => null,
  Button: () => null,
  DisclosureRow: () => null,
  StateDot: () => null,
  SegmentedControl: () => null,
}))

async function mount() {
  const ctx = new Context()
  const tabs = new SidebarRightTabRegistry(ctx)
  const entries: { name: string; key?: string; locale?: string; component: unknown }[] = []
  const dictionariesRegistered = new Map<string, unknown>()
  ctx.provide('sidebarRightTabs', tabs)
  ctx.provide('sidebarRight', {})
  ctx.provide('slots', {
    // The real inject wraps its declaration callback in a ctx effect, so the
    // register disposer is invoked when the plugin fiber disposes.
    inject: (_name: string, register: () => () => void) => ctx.effect(register),
    register: (options: Omit<typeof entries[number], 'component'>, component: unknown) => {
      const entry = { ...options, component }
      entries.push(entry)
      return () => { entries.splice(entries.indexOf(entry), 1) }
    },
  })
  ctx.provide('locale', {
    bind: () => (key: string) => key,
    // The real register returns the disposer the caller's effect holds, so an
    // unload removes the namespace the same way the live service does.
    register: (name: string, values: unknown) => {
      dictionariesRegistered.set(name, values)
      return () => { dictionariesRegistered.delete(name) }
    },
  })
  ctx.provide('connection', {
    rpc: {
      call: async () => ({ ok: true as const, value: catalogOf() }),
      handle: () => async () => {},
    },
  })
  const fiber = await ctx.plugin({ inject: [...inject], apply })
  return {
    tabs, entries, dictionariesRegistered,
    async dispose() { await fiber.dispose(); await ctx.fiber.dispose() },
  }
}

it('registers the tab type, its body, and the dictionaries, then removes them on dispose', async () => {
  const h = await mount()
  try {
    const definition = h.tabs.get('profile-tree')
    expect(definition?.title()).toBe('tab.title')
    expect(h.dictionariesRegistered.get('profileTree')).toEqual(dictionaries)
    expect(h.entries.map(entry => [entry.name, entry.component])).toEqual([['sidebar.right.pane.tab', Panel]])
    expect(zh['tab.title']).not.toBe(en['tab.title'])
  } finally {
    await h.dispose()
  }
  expect(h.tabs.get('profile-tree')).toBeUndefined()
  expect(h.entries).toEqual([])
  expect(h.dictionariesRegistered.size).toBe(0)
  expect(TAB_ID).toBe('dsh-profile-tree')
})

it('the catalog helper finds profiles and nodes and filters visibility', () => {
  const catalog = catalogOf()
  const desktop = snapshotOf(catalog, 'desktop')
  expect(desktop?.profile.kind).toBe('live')
  expect(snapshotOf(catalog, 'missing')).toBeNull()
  expect(snapshotOf(null, 'desktop')).toBeNull()
  const node = desktop?.roots[0]
  expect(node).toBeDefined()
  if (node === undefined) return
  expect(nodeVisible(node, 'all')).toBe(true)
  expect(nodeVisible(node, 'failed')).toBe(node.state === 'failed'
    || (node.children ?? []).some(child => child.state === 'failed'))
})
