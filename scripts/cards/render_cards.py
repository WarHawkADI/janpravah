"""Render the video title cards (prologue + end card) to 1920×1080 PNG, and the prologue narration."""
import asyncio, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

HERE = Path(__file__).resolve().parent
PROLOGUE = ("In twenty twenty-five, crowd crushes killed over a hundred people in India. "
            "At the Maha Kumbh, AI cameras did send alerts, but no one could act in time. "
            "Counting crowds is not enough.")


async def main(audio_dir):
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', headless=True)
        pg = await b.new_page(viewport={'width': 1920, 'height': 1080})
        for name in ['prologue', 'endcard']:
            await pg.goto((HERE / f'{name}.html').as_uri())
            await pg.evaluate('document.fonts.ready')
            await pg.wait_for_timeout(300)
            await pg.screenshot(path=str(HERE / f'{name}.png'))
            print('rendered', name)
        await b.close()
    if audio_dir:
        import edge_tts
        await edge_tts.Communicate(PROLOGUE, voice='en-IN-PrabhatNeural', rate='+5%').save(os.path.join(audio_dir, 'prologue.mp3'))
        print('prologue narration saved')

asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else None))
