"""Run with Python and PyAV after replacing cinematic MP4s. No transcoding."""
from pathlib import Path
import av,json,base64
root=Path(__file__).resolve().parents[1] / 'public/cinematic'
for file in [*root.glob('turnA/*.mp4'),*root.glob('v22/*/end.mp4')]:
 v=av.open(str(file));s=v.streams.video[0];q=[(p.pos,p.size,p.is_keyframe,p.pts) for p in v.demux(video=0) if p.size]
 keys=[i for i,p in enumerate(q) if p[2]]
 assert s.average_rate == 36 and keys[0] == 0
 assert all(b[0] == a[0]+a[1] and b[3] > a[3] for a,b in zip(q,q[1:]))
 print(file.name, len(q), 'frames')
 assert len(q)==(469 if file.name=='end.mp4' else 1396)
 file.with_suffix('.index.json').write_text(json.dumps(dict(config=base64.b64encode(s.codec_context.extradata).decode(),size=file.stat().st_size,offsets=[p[0] for p in q]+[q[-1][0]+q[-1][1]],keys=keys),separators=(',',':')))
