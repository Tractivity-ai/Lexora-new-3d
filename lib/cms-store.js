import { cache } from 'react';
import { randomUUID } from 'node:crypto';

export const hosted = Boolean(process.env.CMS_STORAGE_KEY?.trim());
async function query(path,method='GET',body) {
  const res=await fetch(process.env.SUPABASE_URL.trim()+'/rest/v1/'+path,{
    method,cache:'no-store',signal:AbortSignal.timeout(12000),
    headers:{apikey:process.env.SUPABASE_ANON_KEY.trim(),
      'x-lexora-storage':process.env.CMS_STORAGE_KEY.trim(),
      'Content-Type':'application/json',Prefer:'return=representation'},
    body:body?JSON.stringify(body):undefined
  });
  if(res.status===409 && method!=='GET')return [];
  if(!res.ok)throw new Error('CMS storage unavailable ('+res.status+')');
  return res.json();
}

// One snapshot per server render. Draft visibility is enforced by the content reader.
export const documents=cache(async()=>{
  const result=new Map();
  if(!hosted)return result;
  for(let offset=0;;offset+=100){
    const rows=await query('lexora_content?select=route,body,revision&order=route&limit=100&offset='+offset);
    for(const row of rows)result.set(row.route,row);
    if(rows.length<100)return result;
  }
});

export async function loadImage(name) {
  const [row]=await query('lexora_images?select=payload&name=eq.'+encodeURIComponent(name));
  return row?Buffer.from(row.payload,'base64url'):null;
}

export async function saveDocument(route,body,revision,images){
  if(images.length)await query('lexora_images?select=name','POST',images.map(({path,contents})=>({
    name:path.split('/').at(-1),payload:contents
  })));
  const filter=revision?'&route=eq.'+encodeURIComponent(route)+'&revision=eq.'+revision:'';
  const rows=await query('lexora_content?select=revision'+filter,revision?'PATCH':'POST',{
    route,body,revision:randomUUID(),updated_at:new Date().toISOString()
  });
  return rows.length===1;
}
