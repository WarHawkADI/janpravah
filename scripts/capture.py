"""
Deterministic demo capture. Drives the in-app Director frame by frame (window.__jp) and
screenshots each frame, so the video is an exact recording of the real app.

  python scripts/capture.py <url> <outdir> [fps] [sample_every_s] [durations.json]

sample_every_s = 0 → save every frame (for the final video); otherwise save one frame
every N seconds (for quick visual QA).
"""
import sys, json, asyncio, os, time
from playwright.async_api import async_playwright

async def main():
    url, outdir = sys.argv[1], sys.argv[2]
    fps = float(sys.argv[3]) if len(sys.argv) > 3 else 30
    sample = float(sys.argv[4]) if len(sys.argv) > 4 else 0
    durs = json.load(open(sys.argv[5])) if len(sys.argv) > 5 else None
    os.makedirs(outdir, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True, args=['--force-device-scale-factor=1'])
        pg = await b.new_page(viewport={'width': 1920, 'height': 1080})
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        await pg.goto(url)
        await pg.wait_for_function('window.__jp !== undefined')
        await pg.evaluate('document.fonts.ready')
        if durs:
            await pg.evaluate('d => window.__jp.setDurations(d)', durs)
        steps = await pg.evaluate('window.__jp.steps()')
        total = await pg.evaluate('window.__jp.total()')
        print('steps', steps, 'total', total, flush=True)
        await pg.evaluate('window.__jp.start()')
        dt = 1.0 / fps
        n = 0
        t = 0.0
        next_sample = 0.0
        t0 = time.time()
        while True:
            save = sample == 0 or t >= next_sample - 1e-9
            if save:
                name = f'{outdir}/f{n:05d}.jpg' if sample == 0 else f'{outdir}/s{int(round(t)):04d}.jpg'
                await pg.screenshot(path=name, type='jpeg', quality=92)
                if sample:
                    next_sample += sample
            running = await pg.evaluate(f'window.__jp.frame({dt})')
            n += 1
            t += dt
            if n % 300 == 0:
                print(f'frame {n} t={t:.1f}s elapsed={time.time()-t0:.0f}s', flush=True)
            if not running:
                break
        print('frames', n, 'elapsed', round(time.time() - t0), 's')
        for l in logs[-20:]:
            print(l)
        await b.close()

asyncio.run(main())
