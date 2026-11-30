"""Pick key frames from the capture for the deck and README (times derived from plan.json)."""
import json, os, sys
from PIL import Image

frames, audio, deck_img, docs_img = sys.argv[1:5]
plan = {p['id']: p for p in json.load(open(os.path.join(audio, 'plan.json'), encoding='utf-8'))}
end = lambda sid, back=0.5: plan[sid]['start'] + plan[sid]['dur'] - back
picks = {
    'calm': end('green'),
    'alert': end('forecast'),
    'plan': end('plan'),
    'comms': plan['comms']['start'] + plan['comms']['dur'] * 0.45,
    'compare': end('adapt'),
    'impact': end('impact'),
    'outro': end('outro', 0.4),
}
os.makedirs(deck_img, exist_ok=True)
os.makedirs(docs_img, exist_ok=True)
for name, t in picks.items():
    src = os.path.join(frames, f'f{int(round(t * 30)):05d}.jpg')
    im = Image.open(src).convert('RGB')
    im.save(os.path.join(deck_img, f'ui-{name}.jpg'), quality=90)
    im.resize((1600, 900), Image.LANCZOS).save(os.path.join(docs_img, f'{name}.jpg'), quality=84)
    print(name, f'{t:6.2f}s', os.path.basename(src))
