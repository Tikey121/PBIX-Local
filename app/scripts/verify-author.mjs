import assert from 'node:assert/strict'

export const profile = 'https://github.com/Tikey121'

// Do not open the system browser from an Electron test.
export async function checkAuthor(page, strict = false) {
  const signature = page.locator('.author-signature')
  await signature.waitFor({ state: 'visible' })
  assert.equal(await signature.count(), 1)
  const label = await signature.getAttribute('aria-label')
  assert.match(label, /PBIX Local.*Tikey121.*GitHub/)
  assert.ok(await signature.locator('svg.author-ink').isVisible())
  const icon = await page.locator('link[rel=icon]').getAttribute('href')
  assert.match(icon, /^data:image\/png;base64,/)
  const logo = page.locator('.brand-mark')
  assert.equal(await logo.getAttribute('src'), icon)
  await logo.evaluate(img => img.decode())
  assert.equal(await logo.evaluate(img => img.naturalWidth), 96)
  if (strict) {
    assert.equal(await signature.getAttribute('href'), null)
    await signature.click()
    const panel = page.locator('.author-profile:popover-open')
    assert.equal(await panel.locator('input[readonly]').inputValue(), profile)
    await panel.locator('button').click()
    assert.equal(await panel.count(), 0)
  } else {
    assert.equal(await signature.getAttribute('href'), profile)
    assert.equal(await signature.getAttribute('target'), '_blank')
    assert.equal(await signature.getAttribute('referrerpolicy'), 'no-referrer')
    assert.equal(await signature.getAttribute('rel'), 'noopener noreferrer')
  }
  return label
}

export async function checkFooter(page) {
  const result = await page.locator('.pv-bottombar').evaluate(bar => {
    const visible = [...bar.children].filter(e => e.clientWidth && !e.classList.contains('pv-grow'))
    const boxes = visible.map(e => e.getBoundingClientRect())
    const signature = bar.querySelector('.author-signature').getBoundingClientRect()
    const canvas = document.querySelector('.pv-stage')?.getBoundingClientRect()
    return {
      fits: boxes.every((r,i) => r.left >= 0 && r.right <= innerWidth + 0.5 && (!i || boxes[i-1].right <= r.left)),
      barHeight: bar.getBoundingClientRect().height,
      fitsSignature: signature.width >= 68 && (!canvas || signature.top >= canvas.bottom),
    }
  })
  assert.ok(result.fits && result.fitsSignature && result.barHeight <= 42, JSON.stringify(result))
}
