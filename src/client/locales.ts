import type {} from '@deepseek-ai/dsh-client-ui-slots/client'

/** This plugin's locale dictionary namespace. */
export const NS = 'profileTree'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    profileTree: ProfileTreeKey
  }
}

/** English labels and the key set for all translations. */
export const en = {
  'tab.title': 'Profile tree',
  'tab.description': 'Plugin trees of every local profile',
  'guide.description': 'Inspect the plugin tree of every local profile: live fibers for the running profile, static composition for the others',
  'panel.title': 'Profile tree',
  'page.title': 'Profile plugin trees',
  'page.subtitle': 'Every local profile as a visualized tree: live fibers for the running profile, static composition for the others',
  'refresh': 'Refresh',
  'refreshing': 'Refreshing…',
  'refreshFailed': 'Refresh failed. Check the connection and retry.',
  'loadFailed': 'Profile snapshots are unavailable. Check the connection and retry.',
  'filter.all': 'All',
  'filter.active': 'Active only',
  'filter.disabled': 'Disabled only',
  'filter.failed': 'Failed only',
  'profile.live': 'Live',
  'profile.static': 'Static',
  'profile.current': 'This profile',
  'profile.bundles': 'Bundles',
  'profile.empty': 'No profile directories were readable.',
  'profile.skipped': '{count} profile directories were skipped',
  'state.active': 'Active',
  'state.pending': 'Pending',
  'state.loading': 'Loading',
  'state.failed': 'Failed',
  'state.disposed': 'Disposed',
  'state.unloading': 'Unloading',
  'state.disabled': 'Disabled',
  'state.no-fiber': 'Not running',
  'state.unknown': 'Unknown',
  'node.inject': 'Injects',
  'node.provides': 'Provides',
  'node.waitsFor': 'Waits for {service}',
  'node.satisfiedBy': 'satisfied by {provider}',
  'node.unsatisfied': 'no provider answered',
  'node.unresolved': 'provider unknown (static view)',
  'node.config': 'Config',
  'node.configOmitted': '{count} more keys',
  'node.configDynamic': 'dynamically evaluated',
  'node.error': 'Fiber error',
  'node.disabledInherited': 'disabled by parent',
  'unknown': 'unknown',
  'summary.entries': '{count} entries',
  'summary.buildMs': '{ms} ms',
  'detail.title': 'Entry details',
  'detail.close': 'Close details',
} as const

/** The dictionary key set every translation covers. */
export type ProfileTreeKey = keyof typeof en

/** Simplified Chinese labels. */
export const zh: Record<ProfileTreeKey, string> = {
  'tab.title': 'Profile 插件树',
  'tab.description': '本机全部 profile 的插件树',
  'guide.description': '查看本机每个 profile 的插件树：运行中 profile 显示实时 fiber 状态，其余显示静态组合结果',
  'panel.title': 'Profile 插件树',
  'page.title': 'Profile 插件树',
  'page.subtitle': '每个本地 profile 一棵可视化树：运行中的显示实时 fiber 状态，其余显示静态组合结果',
  'refresh': '刷新',
  'refreshing': '刷新中…',
  'refreshFailed': '刷新失败，请检查连接后重试。',
  'loadFailed': 'Profile 快照不可用，请检查连接后重试。',
  'filter.all': '全部',
  'filter.active': '仅活跃',
  'filter.disabled': '仅禁用',
  'filter.failed': '仅失败',
  'profile.live': '实时',
  'profile.static': '静态',
  'profile.current': '当前 profile',
  'profile.bundles': '组合包',
  'profile.empty': '没有可读取的 profile 目录。',
  'profile.skipped': '已跳过 {count} 个 profile 目录',
  'state.active': '活跃',
  'state.pending': '等待依赖',
  'state.loading': '加载中',
  'state.failed': '失败',
  'state.disposed': '已销毁',
  'state.unloading': '卸载中',
  'state.disabled': '已禁用',
  'state.no-fiber': '未运行',
  'state.unknown': '未知',
  'node.inject': '注入',
  'node.provides': '提供',
  'node.waitsFor': '等待 {service}',
  'node.satisfiedBy': '由 {provider} 提供',
  'node.unsatisfied': '没有提供方',
  'node.unresolved': '提供方未知（静态视图）',
  'node.config': '配置',
  'node.configOmitted': '另有 {count} 个键',
  'node.configDynamic': '动态求值',
  'node.error': 'Fiber 错误',
  'node.disabledInherited': '随父级禁用',
  'unknown': '未知',
  'summary.entries': '{count} 个条目',
  'summary.buildMs': '{ms} 毫秒',
  'detail.title': '条目详情',
  'detail.close': '关闭详情',
}

/** Register dictionaries without adding languages to the app's own selector. */
export const dictionaries = { en, zh }
