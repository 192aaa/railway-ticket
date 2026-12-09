import { test, expect } from '@playwright/test'

/**
 * 浅色 / 深色主题布局一致性回归。
 *
 * 背景：深色主题曾是独立的一套样式，尺寸与浅色不一致，切换主题时页面元素整体位移。
 * 现在两主题共用同一份版式（html[data-theme]），只切换颜色变量。
 * 本用例确保同一页面在两种主题下的元素几何完全一致，防止后续改动重新引入位移。
 *
 * 全部接口使用 page.route mock，不依赖后端；运行前需先 `npm run build`（preview 服务使用 dist）。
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
  '/api/ticket/query': [
    {
      id: 1,
      trainNumber: 'G7',
      seatTypes: '高铁',
      startTime: '2026-12-09T09:00:00',
      endTime: '2026-12-09T13:30:00',
      fromStation: '北京南',
      toStation: '上海虹桥',
      duration: 270,
      businessSeatPrice: 1748,
      businessSeatCount: 2,
      firstSeatPrice: 933,
      firstSeatCount: 5,
      secondSeatPrice: 553,
      secondSeatCount: 23,
      sleeperPrice: 0,
      sleeperCount: 0
    }
  ],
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
  '/api/message/conversations': [
    {
      conversationId: 2,
      name: '张三',
      avatar: '张',
      latestMessage: '你好，明天的车票还有吗？',
      latestTime: '2026-12-09T15:30:00',
      unreadCount: 2,
      isSystem: false
    },
    {
      conversationId: 0,
      name: '系统通知',
      avatar: '系',
      latestMessage: '您的订单已支付成功',
      latestTime: '2026-12-09T12:00:00',
      unreadCount: 0,
      isSystem: true
    }
  ],
  '/api/message/history': [
    { id: 1, content: '你好，明天的车票还有吗？', senderId: 2, createTime: '2026-12-09 15:30:00' },
    { id: 2, content: '有的，上午还有余票。', senderId: 1, createTime: '2026-12-09 15:32:00' }
  ],
  '/api/message/unread-count': 2,
  '/api/admin/users': [{ id: 1, username: 'admin', realName: '管理员', role: 'ADMIN' }],
  '/api/dashboard/overview': {
    totalOrders: 1284,
    todayOrders: 96,
    todayRevenue: 53280,
    totalTrains: 48,
    totalUsers: 3260,
    statusCounts: { PAID: 620, COMPLETED: 410, REFUNDED: 34, PENDING: 120, CANCELLED: 100 }
  },
  '/api/dashboard/top-routes': [{ fromStation: '北京南', toStation: '上海虹桥', count: 328 }],
  '/api/dashboard/trend': [
    { date: '12-08', orders: 102, revenue: 56600 },
    { date: '12-09', orders: 96, revenue: 53280 }
  ],
  '/api/user/info': {
    id: 1,
    username: 'admin',
    realName: '管理员',
    role: 'ADMIN',
    phone: '13800138000',
    createTime: '2025-01-12 09:30:00'
  }
}

const PAGES = [
  { name: 'home', url: '/home' },
  { name: 'home-results', url: '/home', search: true },
  { name: 'orders', url: '/orders' },
  { name: 'profile', url: '/profile' },
  { name: 'messages', url: '/messages' },
  { name: 'dashboard', url: '/dashboard' },
  { name: 'admin', url: '/admin' },
  { name: 'login', url: '/login' },
  { name: 'register', url: '/register' },
  { name: 'notfound', url: '/no-such-page' }
]

const SELECTORS = [
  '.nav-bar',
  '.nav-inner',
  '.hero-title',
  '.search-card',
  '.train-card',
  '.seat-chip',
  '.order-card',
  '.recent-item',
  '.msg-container',
  '.chat-area',
  '.db-header',
  '.stat-card',
  '.el-tabs',
  '.el-table',
  '.auth-card',
  '.nf-title'
]

const VIEWPORTS = [
  { label: '1440', width: 1440, height: 900 },
  { label: '1024', width: 1024, height: 768 },
  { label: '768', width: 768, height: 900 }
]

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

/** 等待入场动画结束，避免采样到动画中间态 */
async function waitSettled(page) {
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((a) => {
      const timing = a.effect?.getComputedTiming?.()
      return timing && Number.isFinite(timing.iterations)
    })
    await Promise.all(finite.map((a) => a.finished.catch(() => {})))
  })
  await page.waitForTimeout(200)
}

async function snapshot(page, url, { search = false } = {}) {
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(1200)
  if (search) {
    await page.getByRole('button', { name: '搜索车票' }).click()
    await page.waitForTimeout(1600)
  }
  await waitSettled(page)

  return page.evaluate((selectors) => {
    const base = {
      scrollHeight: document.documentElement.scrollHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      items: {}
    }
    for (const selector of selectors) {
      base.items[selector] = [...document.querySelectorAll(selector)].map((el) => {
        const rect = el.getBoundingClientRect()
        return [
          Math.round(rect.x),
          Math.round(rect.y + window.scrollY),
          Math.round(rect.width),
          Math.round(rect.height)
        ].join(',')
      })
    }
    return base
  }, SELECTORS)
}

async function setTheme(page, theme) {
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [THEME_KEY, theme]
  )
}

for (const viewport of VIEWPORTS) {
  test.describe(`视口 ${viewport.label}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    for (const target of PAGES) {
      test(`${target.name} 浅色与深色布局一致`, async ({ page }) => {
        await setTheme(page, 'light')
        const light = await snapshot(page, target.url, target)
        await setTheme(page, 'dark')
        const dark = await snapshot(page, target.url, target)

        const diffs = []
        if (light.scrollHeight !== dark.scrollHeight) {
          diffs.push(`scrollHeight ${light.scrollHeight} / ${dark.scrollHeight}`)
        }
        if (light.scrollWidth > light.innerWidth) {
          diffs.push(`浅色横向溢出 ${light.scrollWidth} > ${light.innerWidth}`)
        }
        if (dark.scrollWidth > dark.innerWidth) {
          diffs.push(`深色横向溢出 ${dark.scrollWidth} > ${dark.innerWidth}`)
        }
        for (const selector of SELECTORS) {
          const l = light.items[selector].join(' | ')
          const d = dark.items[selector].join(' | ')
          if (l !== d) diffs.push(`${selector}: 浅( ${l} ) 深( ${d} )`)
        }

        expect(diffs, `${target.name} @ ${viewport.label}: ${diffs.join(' ;; ')}`).toEqual([])
      })
    }
  })
}
