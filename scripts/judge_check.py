"""Simulate a judge: open the deployed app, press 'Guided demo', screenshot at a few moments."""
import asyncio, sys
from playwright.async_api import async_playwright

URL = sys.argv[1]
OUT = sys.argv[2]


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        pg = await b.new_page(viewport={'width': 1536, 'height': 864})
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL)
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{OUT}-0-intro.png')
        await pg.get_by_role('button', name='▶ Watch the 2-minute guided demo').click()
        for i, wait in enumerate([14000, 26000, 30000]):
            await pg.wait_for_timeout(wait)
            await pg.screenshot(path=f'{OUT}-{i + 1}.png')
        print('errors:', errors or 'none')
        await b.close()

asyncio.run(main())
