// Render public listings only. Never sign in or follow employer links.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const plans = JSON.parse(fs.readFileSync(0,'utf8'))
;(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/chromium'})
  const result = {}
  try {
    for (let i = 0; i < plans.length; i += 3) await Promise.all(plans.slice(i,i+3).map(async ([name,url,selector])=>{
      const page = await browser.newPage({ ignoreHTTPSErrors: process.env.FIELDWORK_CLOUD_PROXY === '1' })
      try {
        await page.route('**/*', route => ['media','image','font'].includes(route.request().resourceType()) ? route.abort() : route.continue())
        const response = await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000})
        result[name] = {status:response.status()}
        if (!response.ok()) return
        await page.waitForSelector(selector,{timeout:18000,state:'attached'})
        await page.waitForTimeout(1000)
        result[name].html = (await page.locator(selector).evaluateAll(nodes => nodes.slice(0,80).map(el=>el.outerHTML.slice(0,64000)).join('')))
      } catch { result[name] ||= {status:0} }
      finally { await page.close() }
    }))
    process.stdout.write(JSON.stringify(result))
  } finally { await browser.close() }
})().catch(() => {process.exitCode=1})
