from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = (root / 'guide/index.html').as_uri()
with sync_playwright() as p:
    browser = p.firefox.launch()
    try:
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda req: errors.append(req.url) if not req.url.startswith('file:') else None)
        page.goto(url + '?lang=en')
        assert not errors, errors
        assert page.locator('html').get_attribute('lang') == 'en'
        page.locator('.jump').click()
        assert page.url.endswith('#start')
        assert page.locator('figure a[href*="youtube.com"]').count() == 1
        assert page.locator('#start ol li').count() == 3
        for width in (1280, 360):
            page.set_viewport_size({'width':width,'height':860})
            for lang in ('en','es','ko','ja','zh-CN','zh-TW'):
                page.select_option('#language', lang)
                assert page.locator('html').get_attribute('lang') == lang
                assert page.evaluate("""[...document.querySelectorAll('[data-t],[data-ui]')].every(el=>el.textContent.trim())""")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width,lang)
                page.locator('button').last.click()
                assert page.locator('#sample').evaluate("el => getComputedStyle(el).textShadow!=='none'")
                assert page.locator('#sample').evaluate("el => parseFloat(getComputedStyle(el).letterSpacing)>0")
                page.locator('button').first.click()
                assert page.locator('#sample').evaluate("el => getComputedStyle(el).textShadow==='none'")
            page.locator('.word').scroll_into_view_if_needed()
            page.wait_for_function('[...document.images].every(img=>img.naturalWidth>0)',timeout=3000)
            page.evaluate('scrollTo(0,0)')
            print(width,'OK')
        assert not errors, errors
    finally:
        browser.close()
