import { test, expect } from '@playwright/test'

/**
 * 深色主题「外观」回归。
 *
 * theme-consistency 只校验几何（两主题布局一致），不校验颜色；
 * 本用例补上浮层类界面：命令面板、日期下拉、订单详情弹窗、后台表格/标签页、聊天气泡。
 *
 * 断言方式不写死 RGB，而是与当前主题的 --ios-* 令牌对照：
 *   - 元素计算样式 === 该主题下 var(--ios-xxx) 的解析值（改配色不会假失败）
 *   - 深色面板亮度必须落在暗区间（规则被删、退回默认白底时会红）
 *   - 成对令牌深浅必须不同（防止两套变量写成一样导致上面两条空转）
 *
 * 全部接口 mock，不依赖后端；运行前需 `npm run build`（preview 服务使用 dist）。
 */

const THEME_KEY = 'railflow_theme'

function json(data) {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 200, data, message: 'success' })
  }
}

const MOCK = {
  '/api/order/my': [
    {
      id: 1,
      trainNumber: 'G7',
      seatNo: '08车12A',
      seatType: '二等座',
      price: 553,
      passengerName: '李仁鹏',
      trainDate: '2026-12-09',
      startTime: '09:00',
      endTime: '13:30',
      fromStation: '北京南',
      toStation: '上海虹桥',
      status: 'PAID',
      createTime: '2026-12-09 08:00:00'
    },
    {
      id: 2,
      trainNumber: 'D22',
      seatNo: '03车05F',
      seatType: '一等座',
      price: 933,
      passengerName: '李仁鹏',
      trainDate: '2026-12-10',
      startTime: '14:10',
      endTime: '20:00',
      fromStation: '北京南',
      toStation: '杭州东',
      status: 'REFUNDED',
      createTime: '2026-12-08 10:00:00'
    }
  ],
  '/api/admin/users': [
    { id: 1, username: 'admin', realName: '管理员', role: 'ADMIN' },
    { id: 2, username: 'zhangsan', realName: '张三', role: 'USER' }
  ],
  '/api/message/conversations': [
    {
      conversationId: 2,
      name: '张三',
      avatar: '张',
      latestMessage: '你好，明天的车票还有吗？',
      latestTime: '2026-12-09T15:30:00',
      unreadCount: 2,
      isSystem: false
    }
  ],
  '/api/message/history': [
    { id: 1, content: '你好，明天的车票还有吗？', senderId: 2, createTime: '2026-12-09 15:30:00' },
    { id: 2, content: '有的，上午还有余票。', senderId: 1, createTime: '2026-12-09 15:32:00' }
  ],
  '/api/message/unread-count': 2,
  '/api/user/info': {
    id: 1,
    username: 'admin',
    realName: '管理员',
    role: 'ADMIN',
    phone: '13800138000',
    createTime: '2025-01-12 09:30:00'
  }
}

test.use({ viewport: { width: 1440, height: 900 } })

test.beforeEach(async ({ context, page }) => {
  await context.addInitScript(() => {
    sessionStorage.setItem('token', 'mock')
    sessionStorage.setItem(
      'user',
      JSON.stringify({ id: 1, username: 'admin', realName: '管理员', role: 'ADMIN' })
    )
  })

  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const key = Object.keys(MOCK).find((k) => path.startsWith(k))
    return route.fulfill(json(key ? MOCK[key] : []))
  })

  // 先落到同源页面，之后才能读写 localStorage
  await page.goto('/login')
})

async function open(page, theme, url) {
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, theme])
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(900)
}

/** 读取元素计算样式，并返回它与指定主题令牌解析值的对照 */
async function readStyle(page, selector, prop, token) {
  const value = await page
    .locator(selector)
    .first()
    .evaluate((el, p) => getComputedStyle(el)[p], prop)

  const expected = await page.evaluate((t) => {
    const probe = document.createElement('div')
    probe.style.cssText = `position:fixed;left:-9999px;background:var(${t});color:var(${t})`
    document.body.appendChild(probe)
    const style = getComputedStyle(probe)
    const out = { backgroundColor: style.backgroundColor, color: style.color }
    probe.remove()
    return out
  }, token)

  return { value, expected: expected[prop] }
}

/** 解析 rgb()/rgba() 为相对亮度，用于判断「深色确实是暗的」 */
function luminance(color) {
  const [r, g, b] = color.match(/[\d.]+/g).map(Number)
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const v = channel / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

/** 解析 rgba() 的 alpha，用于判断深色遮罩是否更重 */
function alpha(color) {
  const parts = color.match(/[\d.]+/g).map(Number)
  return parts.length === 4 ? parts[3] : 1
}

/** 依次在浅色 / 深色下打开页面、执行交互并取样 */
async function sampleBoth(page, url, setup, read) {
  const result = {}
  for (const theme of ['light', 'dark']) {
    await open(page, theme, url)
    await setup(page)
    result[theme] = await read(page)
  }
  return result
}

test('成对主题令牌深浅不同', async ({ page }) => {
  const tokens = [
    '--ios-bg',
    '--ios-surface',
    '--ios-surface-2',
    '--ios-glass-panel',
    '--ios-label',
    '--ios-overlay'
  ]
  const read = {}

  for (const theme of ['light', 'dark']) {
    await open(page, theme, '/home')
    read[theme] = await page.evaluate((list) => {
      const style = getComputedStyle(document.documentElement)
      return Object.fromEntries(list.map((t) => [t, style.getPropertyValue(t).trim()]))
    }, tokens)
  }

  for (const token of tokens) {
    expect(read.dark[token], `${token} 深色未覆盖浅色`).not.toBe(read.light[token])
  }
})

test('命令面板：深色玻璃面板与更重遮罩', async ({ page }) => {
  const res = await sampleBoth(
    page,
    '/home',
    (p) => p.keyboard.press('Control+k'),
    async (p) => ({
      boxVisible: await p.locator('.palette-box').isVisible(),
      box: await readStyle(p, '.palette-box', 'backgroundColor', '--ios-glass-panel'),
      overlay: await readStyle(p, '.palette-overlay', 'backgroundColor', '--ios-overlay')
    })
  )

  for (const theme of ['light', 'dark']) {
    expect(res[theme].boxVisible, `${theme} 命令面板未打开`).toBe(true)
    expect(res[theme].box.value, `${theme} 面板底色未使用 --ios-glass-panel`).toBe(
      res[theme].box.expected
    )
    expect(res[theme].overlay.value, `${theme} 遮罩未使用 --ios-overlay`).toBe(
      res[theme].overlay.expected
    )
  }

  expect(luminance(res.light.box.value), '浅色面板应为亮色').toBeGreaterThan(0.7)
  expect(luminance(res.dark.box.value), '深色面板应为暗色').toBeLessThan(0.15)
  expect(alpha(res.dark.overlay.value), '深色遮罩应比浅色更重').toBeGreaterThan(
    alpha(res.light.overlay.value)
  )
})

test('日期下拉：深色面板与禁用日期底色', async ({ page }) => {
  const res = await sampleBoth(
    page,
    '/home',
    async (p) => {
      await p.locator('.date-input input').click()
      await expect(p.locator('.el-picker-panel')).toBeVisible()
    },
    async (p) => {
      const disabled = p.locator('.el-date-table td.disabled .el-date-table-cell')
      return {
        panel: await readStyle(p, '.el-picker-panel', 'backgroundColor', '--ios-glass-panel'),
        disabledCount: await disabled.count(),
        disabledBg: (await disabled.count())
          ? await readStyle(
              p,
              '.el-date-table td.disabled .el-date-table-cell',
              'backgroundColor',
              '--ios-surface-2'
            )
          : null
      }
    }
  )

  for (const theme of ['light', 'dark']) {
    expect(res[theme].panel.value, `${theme} 日期面板底色未使用 --ios-glass-panel`).toBe(
      res[theme].panel.expected
    )
  }

  expect(luminance(res.light.panel.value), '浅色日期面板应为亮色').toBeGreaterThan(0.7)
  expect(luminance(res.dark.panel.value), '深色日期面板应为暗色').toBeLessThan(0.15)

  expect(res.dark.disabledCount, '当前月份应存在禁用日期').toBeGreaterThan(0)
  expect(res.dark.disabledBg.value, '深色禁用日期底色未使用 --ios-surface-2').toBe(
    res.dark.disabledBg.expected
  )
  expect(luminance(res.dark.disabledBg.value), '深色禁用日期底色应为暗色').toBeLessThan(0.2)
})

test('订单详情弹窗：深色面板与标题颜色', async ({ page }) => {
  const res = await sampleBoth(
    page,
    '/orders',
    async (p) => {
      await p.locator('.ticket-card .ticket-left').first().click()
      await expect(p.locator('.ticket-detail-dialog')).toBeVisible()
    },
    async (p) => ({
      dialog: await readStyle(p, '.el-dialog', 'backgroundColor', '--ios-glass-panel'),
      title: await readStyle(p, '.el-dialog__title', 'color', '--ios-label')
    })
  )

  for (const theme of ['light', 'dark']) {
    expect(res[theme].dialog.value, `${theme} 弹窗底色未使用 --ios-glass-panel`).toBe(
      res[theme].dialog.expected
    )
    expect(res[theme].title.value, `${theme} 弹窗标题未使用 --ios-label`).toBe(
      res[theme].title.expected
    )
  }

  expect(luminance(res.light.dialog.value), '浅色弹窗应为亮色').toBeGreaterThan(0.7)
  expect(luminance(res.dark.dialog.value), '深色弹窗应为暗色').toBeLessThan(0.15)
  expect(luminance(res.light.title.value), '浅色标题应为深字').toBeLessThan(0.15)
  expect(luminance(res.dark.title.value), '深色标题应为浅字').toBeGreaterThan(0.7)
})

test('后台表格与标签页：深色表头与激活态蓝色', async ({ page }) => {
  const res = await sampleBoth(
    page,
    '/admin',
    async (p) => {
      await expect(p.locator('.el-table th.el-table__cell').first()).toBeVisible()
    },
    async (p) => ({
      headBg: await readStyle(p, '.el-table th.el-table__cell', 'backgroundColor', '--ios-surface-2'),
      headColor: await readStyle(p, '.el-table th.el-table__cell', 'color', '--ios-secondary'),
      activeTab: await readStyle(p, '.el-tabs__item.is-active', 'color', '--ios-blue')
    })
  )

  for (const theme of ['light', 'dark']) {
    expect(res[theme].headBg.value, `${theme} 表头底色未使用 --ios-surface-2`).toBe(
      res[theme].headBg.expected
    )
    expect(res[theme].headColor.value, `${theme} 表头文字未使用 --ios-secondary`).toBe(
      res[theme].headColor.expected
    )
  }

  // 浅色沿用 Element 默认主色，深色单独改成 iOS 蓝
  expect(res.dark.activeTab.value, '深色激活标签未使用 --ios-blue').toBe(
    res.dark.activeTab.expected
  )
  expect(luminance(res.dark.headBg.value), '深色表头应为暗色').toBeLessThan(0.2)
  expect(luminance(res.dark.headColor.value), '深色表头文字应为浅字').toBeGreaterThan(0.25)
})

test('聊天气泡：深色下己方蓝色、对方深灰', async ({ page }) => {
  const res = await sampleBoth(
    page,
    '/messages',
    async (p) => {
      await p.locator('.msg-bubble.mine .bubble-text').first().waitFor({ state: 'visible' })
    },
    async (p) => ({
      mine: await readStyle(p, '.msg-bubble.mine .bubble-text', 'backgroundColor', '--ios-blue'),
      other: await readStyle(
        p,
        '.msg-bubble:not(.mine):not(.system) .bubble-text',
        'backgroundColor',
        '--ios-surface-2'
      )
    })
  )

  for (const theme of ['light', 'dark']) {
    expect(res[theme].mine.value, `${theme} 己方气泡未使用 --ios-blue`).toBe(res[theme].mine.expected)
    expect(res[theme].other.value, `${theme} 对方气泡未使用 --ios-surface-2`).toBe(
      res[theme].other.expected
    )
  }

  expect(luminance(res.dark.other.value), '深色对方气泡应为暗色').toBeLessThan(0.2)
  expect(luminance(res.light.other.value), '浅色对方气泡应为亮色').toBeGreaterThan(0.7)
})
