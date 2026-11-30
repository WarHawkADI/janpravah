"""
Generate narration clips (edge-tts neural voices), measure them, and emit step durations
for the in-app Director so video and voice stay in sync.

  python scripts/tts.py <outdir> [impact_text]
"""
import asyncio, json, os, re, subprocess, sys
import edge_tts
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
HERE = os.path.dirname(os.path.abspath(__file__))
MIN_DUR = {  # minimum on-screen time per step (seconds) — visuals need time too
    'intro': 9, 'physics': 11, 'green': 8, 'forecast': 13, 'plan': 15, 'comms': 12,
    'approve': 8, 'ff': 13, 'adapt': 12, 'impact': 11, 'outro': 11,
}
LEAD_IN = 0.6   # silence before narration within a step
TAIL = 1.0      # breathing room after narration


def duration(path):
    out = subprocess.run([FF, '-i', path], capture_output=True, text=True).stderr
    m = re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)', out)
    h, mi, s = m.groups()
    return int(h) * 3600 + int(mi) * 60 + float(s)


async def say(text, voice, rate, path):
    await edge_tts.Communicate(text, voice=voice, rate=rate).save(path)


async def main():
    outdir = sys.argv[1]
    os.makedirs(outdir, exist_ok=True)
    cfg = json.load(open(os.path.join(HERE, 'narration.json'), encoding='utf-8'))
    impact = sys.argv[2] if len(sys.argv) > 2 else None
    plan = []
    t = 0.0
    for st in cfg['steps']:
        text = st['text']
        if text == 'IMPACT_PLACEHOLDER':
            text = impact or 'Across this surge, crush exposure fell to almost zero, while more pilgrims completed their holy dip.'
        p = os.path.join(outdir, f"{st['id']}.mp3")
        await say(text, cfg['voice'], cfg['rate'], p)
        d = duration(p)
        clips = [{'file': p, 'at': t + LEAD_IN, 'dur': d}]
        end = LEAD_IN + d
        if 'extra' in st:
            e = st['extra']
            p2 = os.path.join(outdir, f"{st['id']}-extra.mp3")
            await say(e['text'], e['voice'], e['rate'], p2)
            d2 = duration(p2)
            clips.append({'file': p2, 'at': t + end + 0.5, 'dur': d2})
            end += 0.5 + d2
        step_dur = max(MIN_DUR.get(st['id'], 8), round(end + TAIL, 2))
        plan.append({'id': st['id'], 'start': round(t, 3), 'dur': step_dur, 'clips': clips, 'text': text})
        print(f"{st['id']:9s} speech {end:5.2f}s -> step {step_dur:5.2f}s")
        t += step_dur
    json.dump(plan, open(os.path.join(outdir, 'plan.json'), 'w'), indent=2)
    json.dump({p['id']: p['dur'] for p in plan}, open(os.path.join(outdir, 'durations.json'), 'w'), indent=2)
    print('total', round(t, 2), 's')

asyncio.run(main())
