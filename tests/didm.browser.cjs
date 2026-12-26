const { chromium } = require('playwright'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--no-sandbox'],
  })
  try {
    const dir = path.resolve(process.argv[2])
    const reviewed = fs
      .readFileSync(path.join(dir, 'index.html'), 'utf8')
      .includes('SOURCE MONITOR')
    const csp = fs
      .readFileSync(path.join(dir, '_headers'), 'utf8')
      .match(/Content-Security-Policy: (.+)/)[1]
    assert(
      !fs
        .readFileSync(path.join(process.argv[3], 'index.html'), 'utf8')
        .includes('didm'),
    )
    for (const width of [390, 1440]) {
      const p = await b.newPage({
        viewport: { width, height: 900 },
        serviceWorkers: 'block',
      })
      p.setDefaultTimeout(4000)
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.route('**/*', async (r) => {
        const u = new URL(r.request().url())
        if (reviewed && u.pathname === '/beta/disruption-summary')
          return r.fulfill({
            json: (await import('../didm/service.mjs')).seed(),
          })
        const file = path.join(
          dir,
          u.pathname === '/' ? 'index.html' : u.pathname,
        )
        if (
          u.origin !== 'https://staging.invalid' ||
          !file.startsWith(dir + path.sep) ||
          !fs.existsSync(file)
        )
          return r.abort()
        return r.fulfill({
          path: file,
          headers: { 'content-security-policy': csp },
        })
      })
      await p.goto('https://staging.invalid/')
      if (width < 800) await p.click('#showReports')
      await p.click('#didmOpen')
      if (process.env.DIDM_SCREEN)
        await p
          .locator('#didm')
          .screenshot({ path: process.env.DIDM_SCREEN + width + '.png' })
      assert.match(await p.innerText('#didmScope'), /Europe · 30 days/)
      if(reviewed)assert.match(await p.innerText('#didmMetrics'),/European sources.*7 current[\s\S]*EASA[\s\S]*CERT-FR/)
      const samples = []
      for (let i = 0; i < 24; i++) {
        const start = performance.now()
        await p.selectOption('#didmDays', String([7, 30, 90, 365][i % 4]))
        await p.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(() => r())),
            ),
        )
        samples.push(performance.now() - start)
      }
      await p.selectOption('#didmRegion', 'Nordic/Baltic')
      await p.selectOption('#didmDays', '7')
      assert.match(
        await p.innerText('#didmMetrics'),
        reviewed ? /No reviewed data in scope/ : /Reported disruptions · 3/,
      )
      assert(
        await p
          .locator('#didm')
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      )
      await p.reload()
      await p.waitForSelector('#didm[open]')
      assert.match(await p.innerText('#didmScope'), /Nordic\/Baltic · 7 days/)
      await p.keyboard.press('Escape')
      await p.waitForSelector('#didm', { state: 'hidden' })
      if (width < 800) await p.click('#showReports')
      await p.click('#changed')
      await p.click('#didmDelta')
      await p.waitForSelector('#didm[open]')
      assert.deepEqual(errors, [])
      console.log(
        'T-01 T-09',
        width,
        'local p95 ms',
        samples.sort((a, b) => a - b)[22],
      )
    }
  } finally {
    await b.close()
  }
})()
