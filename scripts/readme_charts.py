"""Generate README charts as SVG from docs/benchmark.json and docs/closed-loop-log.txt."""
import json, re

FONT = "font-family='Segoe UI, Helvetica, Arial, sans-serif'"
BG = '#0b1221'
INK = '#e7ecf5'
MUTED = '#8b97ad'
GRID = '#1f2a40'


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;')


# ------------------------------------------------------------ benchmark chart
b = json.load(open('docs/benchmark.json', encoding='utf-8'))
W, H = 900, 380
preds = [('janpravah', 'JanPravah', '#ff9f1c'), ('counters', 'Gate counters only', '#8a9bb8'), ('persistence', 'Persistence (counting CCTV)', '#f43f5e')]
hs = ['300', '600', '900']
labels = ['5 min', '10 min', '15 min']
ox, oy, cw, ch = 70, 70, 470, 240
ymax = 2.6
svg = [f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}' {FONT}>",
       f"<rect width='{W}' height='{H}' rx='16' fill='{BG}'/>",
       f"<text x='{ox - 40}' y='36' fill='{INK}' font-size='17' font-weight='700'>Forecast error in busy zones (MAE, persons/m²) · lower is better</text>"]
for v in [0, 0.5, 1, 1.5, 2, 2.5]:
    y = oy + ch - v / ymax * ch
    svg.append(f"<line x1='{ox}' x2='{ox + cw}' y1='{y:.1f}' y2='{y:.1f}' stroke='{GRID}'/>")
    svg.append(f"<text x='{ox - 10}' y='{y + 4:.1f}' fill='{MUTED}' font-size='12' text-anchor='end'>{v:g}</text>")
gw = cw / 3
bw = 34
for gi, h in enumerate(hs):
    gx = ox + gi * gw + (gw - 3 * bw - 12) / 2
    for pi, (k, name, col) in enumerate(preds):
        v = b['maeBusy'][k][h]
        bh = v / ymax * ch
        x = gx + pi * (bw + 6)
        y = oy + ch - bh
        svg.append(f"<rect x='{x:.1f}' y='{y:.1f}' width='{bw}' height='{bh:.1f}' rx='4' fill='{col}'/>")
        svg.append(f"<text x='{x + bw / 2:.1f}' y='{y - 6:.1f}' fill='{INK}' font-size='11.5' text-anchor='middle'>{v:.2f}</text>")
    svg.append(f"<text x='{ox + gi * gw + gw / 2:.1f}' y='{oy + ch + 22}' fill='{INK}' font-size='13' text-anchor='middle'>{labels[gi]} ahead</text>")
# recall panel
rx = 600
svg.append(f"<text x='{rx}' y='{oy + 4}' fill='{INK}' font-size='15' font-weight='700'>New crushes caught (15-min horizon)</text>")
for pi, (k, name, col) in enumerate(preds):
    d = b['detection'][k]
    rec = d['recall'] or 0
    y = oy + 34 + pi * 66
    svg.append(f"<text x='{rx}' y='{y}' fill='{MUTED}' font-size='12.5'>{esc(name)}</text>")
    svg.append(f"<rect x='{rx}' y='{y + 8}' width='260' height='18' rx='9' fill='{GRID}'/>")
    if rec > 0:
        svg.append(f"<rect x='{rx}' y='{y + 8}' width='{260 * rec:.1f}' height='18' rx='9' fill='{col}'/>")
    lead = d['medianLeadMin']
    extra = f" · median lead {lead:.1f} min" if lead else ''
    svg.append(f"<text x='{rx}' y='{y + 44}' fill='{INK}' font-size='12.5' font-weight='700'>{rec * 100:.0f}% recall{extra}</text>")
# legend
lx = ox
for k, name, col in preds:
    svg.append(f"<rect x='{lx}' y='{H - 34}' width='12' height='12' rx='3' fill='{col}'/>")
    svg.append(f"<text x='{lx + 18}' y='{H - 24}' fill='{MUTED}' font-size='12.5'>{esc(name)}</text>")
    lx += 30 + len(name) * 7.2
svg.append(f"<text x='{W - 20}' y='{H - 24}' fill='{MUTED}' font-size='11' text-anchor='end'>{b['cases']} cases × {b['zonesPerCase']} zones · 3 scenarios</text>")
svg.append('</svg>')
open('docs/img/benchmark.svg', 'w', encoding='utf-8').write('\n'.join(svg))

# ------------------------------------------------------------ closed-loop chart
rows = []
for line in open('docs/closed-loop-log.txt', encoding='utf-8'):
    m = re.match(r'(\d\d):(\d\d):\d\d live ([\d.]+) .*?\|\| shadow ([\d.]+)', line)
    if m:
        t = int(m.group(1)) * 60 + int(m.group(2))
        rows.append((t, float(m.group(3)), float(m.group(4))))
plans = [l[:5] for l in open('docs/closed-loop-log.txt', encoding='utf-8') if 'PLAN' in l and 'no change' not in l]
W, H = 900, 340
ox, oy, cw, ch = 60, 56, 800, 220
t0, t1 = rows[0][0], rows[-1][0]
ymax = 7
X = lambda t: ox + (t - t0) / (t1 - t0) * cw
Y = lambda v: oy + ch - min(v, ymax) / ymax * ch
svg = [f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}' {FONT}>",
       f"<rect width='{W}' height='{H}' rx='16' fill='{BG}'/>",
       f"<text x='{ox - 30}' y='32' fill='{INK}' font-size='17' font-weight='700'>Closed loop · worst-zone peak density, Shahi Snan surge (persons/m²)</text>",
       f"<rect x='{ox}' y='{Y(ymax):.1f}' width='{cw}' height='{Y(5) - Y(ymax):.1f}' fill='#f43f5e' opacity='0.10'/>"]
for v in range(0, 8):
    svg.append(f"<line x1='{ox}' x2='{ox + cw}' y1='{Y(v):.1f}' y2='{Y(v):.1f}' stroke='{GRID}'/>")
    svg.append(f"<text x='{ox - 8}' y='{Y(v) + 4:.1f}' fill='{MUTED}' font-size='11.5' text-anchor='end'>{v}</text>")
svg.append(f"<line x1='{ox}' x2='{ox + cw}' y1='{Y(5):.1f}' y2='{Y(5):.1f}' stroke='#f43f5e' stroke-dasharray='6 5'/>")
svg.append(f"<text x='{ox + cw - 4}' y='{Y(5) - 7:.1f}' fill='#fb7185' font-size='12' text-anchor='end' font-weight='700'>crush risk ≥ 5 p/m²</text>")
for p in plans:
    hh, mm = map(int, p.split(':'))
    t = hh * 60 + mm
    if t0 <= t <= t1:
        svg.append(f"<line x1='{X(t):.1f}' x2='{X(t):.1f}' y1='{oy}' y2='{oy + ch}' stroke='#a78bfa' stroke-opacity='0.35' stroke-dasharray='2 4'/>")
for t in range(t0, t1 + 1, 5):
    svg.append(f"<text x='{X(t):.1f}' y='{oy + ch + 20}' fill='{MUTED}' font-size='11.5' text-anchor='middle'>{t // 60:02d}:{t % 60:02d}</text>")
pts = lambda i: ' '.join(f'{X(r[0]):.1f},{Y(r[i]):.1f}' for r in rows)
svg.append(f"<polyline points='{pts(2)}' fill='none' stroke='#f43f5e' stroke-width='3'/>")
svg.append(f"<polyline points='{pts(1)}' fill='none' stroke='#5eead4' stroke-width='3'/>")
ly = H - 22
svg.append(f"<rect x='{ox}' y='{ly - 10}' width='22' height='4' fill='#f43f5e'/><text x='{ox + 30}' y='{ly - 4}' fill='{INK}' font-size='12.5'>No action (shadow twin): 109,095 crush person-minutes</text>")
svg.append(f"<rect x='{ox + 400}' y='{ly - 10}' width='22' height='4' fill='#5eead4'/><text x='{ox + 430}' y='{ly - 4}' fill='{INK}' font-size='12.5'>With JanPravah: 0 · +4.0% holy dips</text>")
svg.append(f"<text x='{W - 20}' y='{oy - 12}' fill='#a78bfa' font-size='11' text-anchor='end'>┆ = plan change by MPC autopilot</text>")
svg.append('</svg>')
open('docs/img/closed-loop.svg', 'w', encoding='utf-8').write('\n'.join(svg))
print('charts written', len(rows), 'points,', len(plans), 'plan changes')
