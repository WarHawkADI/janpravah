"""Screenshot helper: python -I scripts/shot.py <url> <out.png> [wait_ms] [width] [height] [js-to-run-before]"""
import sys, asyncio
from playwright.async_api import async_playwright

async def main():
    url, out = sys.argv[1], sys.argv[2]
    wait = int(sys.argv[3]) if len(sys.argv) > 3 else 4000
    w = int(sys.argv[4]) if len(sys.argv) > 4 else 1920
    h = int(sys.argv[5]) if len(sys.argv) > 5 else 1080
    js = sys.argv[6] if len(sys.argv) > 6 else None
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        pg = await b.new_page(viewport={'width': w, 'height': h})
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        await pg.goto(url)
        if js:
            await pg.evaluate(js)
        await pg.wait_for_timeout(wait)
        await pg.screenshot(path=out)
        for l in logs[-15:]:
            print(l)
        await b.close()

asyncio.run(main())
