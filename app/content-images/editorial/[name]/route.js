import { hosted, loadImage } from '../../../../lib/cms-store';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Serve newly uploaded files before the next public asset scan.
export async function GET(request,{params}) {
  const {name}=await params;
  const match=/^[a-f0-9-]{36}\.(jpg|png|webp)$/.exec(name);
  if(!match) return new Response(null,{status:404});
  try {
    const bytes=hosted?await loadImage(name):await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(),'public/content-images/editorial',name));
    if(!bytes)return new Response(null,{status:404});
    return new Response(bytes,{headers:{
      'Content-Type':'image/'+(match[1]==='jpg'?'jpeg':match[1]),
      'Cache-Control':'public, max-age=31536000, immutable',
      'X-Content-Type-Options':'nosniff',
    }});
  } catch(error) {
    if(error.code==='ENOENT') return new Response(null,{status:404});
    throw error;
  }
}
