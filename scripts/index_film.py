"""Index the cinematic MP4s with PyAV. Use --motion to also rebuild the
scroll tracks with FFmpeg before indexing. Bump scrub2 in filmPlayback.js
and here when replacing a master to invalidate cached media.
"""
from pathlib import Path
import av,json,base64
root=Path(__file__).resolve().parents[1] / 'public/cinematic'
if __name__ == '__main__':
 import subprocess,sys
 if '--compact' in sys.argv:
  # Same portrait crop and 36 fps timeline, matched 12-frame keyframes.
  out=root/'compact1'
  out.mkdir(exist_ok=True)
  subprocess.run(['ffmpeg','-v','error','-y','-i',str(root/'turnA/portrait.mp4'),'-an',
   '-vf','scale=704:990:flags=lanczos,unsharp=5:5:0.32:3:3:0','-c:v','libx264',
   '-threads','4','-preset','slower','-crf','19','-maxrate','1840k','-bufsize','920k',
   '-g','12','-sc_threshold','0','-bf','0','-pix_fmt','yuv420p','-movflags','+faststart',
   str(out/'tall.mp4')],check=True)
 if '--motion' in sys.argv:
  out=root/'scrub2'
  out.mkdir(exist_ok=True)
  for name,src,w,h,rate in [('wide','turnA/desktop',1600,900,4600),('tall','turnA/portrait',704,990,2850),('end','v22/desktop/end',1440,810,3700)]:
   subprocess.run(['ffmpeg','-v','error','-y','-i',str(root/(src+'.mp4')),'-an',
    '-vf',f'scale={w}:{h}:flags=lanczos,unsharp=5:5:0.32:3:3:0','-c:v','libx264','-threads','4','-preset','fast',
    '-crf','19','-maxrate',str(rate)+'k','-bufsize',str(rate//2)+'k','-g','12',
    '-sc_threshold','0','-bf','0','-pix_fmt','yuv420p','-movflags','+faststart',str(out/(name+'.mp4'))],check=True)
for file in [*root.glob('compact1/*.mp4'),*root.glob('scrub2/*.mp4'),*root.glob('turnA/*.mp4'),*root.glob('v22/*/end.mp4')]:
 v=av.open(str(file));s=v.streams.video[0];q=[(p.pos,p.size,p.is_keyframe,p.pts) for p in v.demux(video=0) if p.size]
 keys=[i for i,p in enumerate(q) if p[2]]
 assert s.average_rate == 36 and keys[0] == 0
 assert all(b[0] == a[0]+a[1] and b[3] > a[3] for a,b in zip(q,q[1:]))
 print(file.name, len(q), 'frames')
 assert len(q)==(469 if file.name=='end.mp4' else 1396)
 file.with_suffix('.index.json').write_text(json.dumps(dict(config=base64.b64encode(s.codec_context.extradata).decode(),size=file.stat().st_size,offsets=[p[0] for p in q]+[q[-1][0]+q[-1][1]],keys=keys),separators=(',',':')))
