"""
Mux the demo video: prologue card → captured app frames → end card, with narration.

  python scripts/encode.py <frames_dir> <audio_dir> <out.mp4> [--cards scripts/cards]

audio_dir must contain plan.json (from tts.py) and, when cards are used, prologue.mp3.
"""
import json, os, re, subprocess, sys
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
FPS = 30
frames, audio, out = sys.argv[1], sys.argv[2], sys.argv[3]
cards = sys.argv[sys.argv.index('--cards') + 1] if '--cards' in sys.argv else None


def duration(path):
    err = subprocess.run([FF, '-i', path], capture_output=True, text=True).stderr
    h, m, s = re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)', err).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


plan = json.load(open(os.path.join(audio, 'plan.json'), encoding='utf-8'))
clips = [dict(c) for st in plan for c in st['clips']]
offset = 0.0
END = 6.0
cmd = [FF, '-y']
if cards:
    pro_audio = os.path.join(audio, 'prologue.mp3')
    pro_dur = duration(pro_audio)
    offset = round(0.5 + pro_dur + 0.9, 2)  # prologue card length
    clips.insert(0, {'file': pro_audio, 'at': 0.5 - offset})  # shifted back below
    cmd += ['-loop', '1', '-framerate', str(FPS), '-t', str(offset), '-i', os.path.join(cards, 'prologue.png')]
cmd += ['-framerate', str(FPS), '-i', os.path.join(frames, 'f%05d.jpg')]
if cards:
    cmd += ['-loop', '1', '-framerate', str(FPS), '-t', str(END), '-i', os.path.join(cards, 'endcard.png')]
n_video = 3 if cards else 1
filters = []
if cards:
    filters.append(f'[0:v]scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,fade=t=in:st=0:d=0.6,fade=t=out:st={offset - 0.5}:d=0.5[v0]')
    filters.append('[1:v]scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,fade=t=in:st=0:d=0.5[v1]')
    filters.append(f'[2:v]scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,fade=t=in:st=0:d=0.6,fade=t=out:st={END - 0.8}:d=0.8[v2]')
    filters.append('[v0][v1][v2]concat=n=3:v=1:a=0[v]')
    vmap = '[v]'
else:
    vmap = '0:v'
for k, c in enumerate(clips):
    cmd += ['-i', c['file']]
    ms = int(round((c['at'] + offset) * 1000))
    pa = ',aecho=0.8:0.6:35|70:0.22|0.12' if c['file'].endswith('-extra.mp3') else ''  # light PA-speaker echo
    filters.append(f'[{n_video + k}:a]aresample=48000{pa},adelay={ms}|{ms}[a{k}]')
mix = ''.join(f'[a{k}]' for k in range(len(clips)))
filters.append(f'{mix}amix=inputs={len(clips)}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]')
cmd += [
    '-filter_complex', ';'.join(filters),
    '-map', vmap, '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-r', str(FPS),
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
    '-movflags', '+faststart', out,
]
subprocess.run(cmd, check=True)
print('wrote', out, round(os.path.getsize(out) / 1e6, 1), 'MB', 'prologue', offset, 's')
