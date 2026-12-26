import { hosted, saveDocument } from '../../../../lib/cms-store';
import { isDeepStrictEqual } from 'node:util';
import { SESSION_COOKIE, sessionIdentity, sameOrigin, localPreview } from '../../../../lib/admin-auth';
import { inventory } from '../../../../lib/admin-seo';
import { changeState, applyChanges, readContent } from '../../../../lib/admin-state';
import { practices } from '../../../../components/practiceContent';
import { randomUUID } from 'node:crypto';

const fail = (message,status=400) => Response.json({message},{status});
const identity = request => sessionIdentity(request.cookies.get(SESSION_COOKIE)?.value);
function summary({kind,route,data},editable) {
  const page = {kind,route,heading:data.title || route};
  if (editable) page.fields=data;
  if (kind !== 'blogs') return page;
  return {...page,status:data.status || 'draft',publishAt:data.publishAt || null,
    words:String(data.body || '').trim().split(/\s+/).filter(Boolean).length,
    keyword:data.focusKeyword || '',noindex:!!data.noindex,
    titleLength:data.seoTitle?.trim().length || 0,descriptionLength:data.seoDescription?.trim().length || 0};
}

export async function GET(request) {
  const user=identity(request);
  if (!user) return fail('Authentication required',401);
  const records=(await inventory()).filter(r=>r.kind==='blogs'||user.role!=='writer')
    .map(r=>summary(r,user.role==='admin'));
  return Response.json({user,records},{headers:{'Cache-Control':'private, no-store'}});
}

const blogDefaults={title:'',category:'',intro:'',image:'',body:'',author:'',reviewer:'',practice:'litigation',tags:[],publishAt:null,status:'draft'};
const seo={seoTitle:'',seoDescription:'',focusKeyword:'',imageAlt:'',noindex:false,schemaEnabled:true};
function fits(value,example) {
  if (value===example) return true;
  if (Array.isArray(example)) return Array.isArray(value)&&value.every((item,i)=>fits(item,example[i]??example[0]??''));
  if (example && typeof example==='object') return value && typeof value==='object' && !Array.isArray(value)
    && Object.keys(value).length===Object.keys(example).length && Object.keys(example).every(k=>fits(value[k],example[k]));
  return typeof value==='string' && (example===null || typeof example==='string') || typeof value==='boolean' && typeof example==='boolean';
}

export async function POST(request) {
  const user=identity(request);
  if (user?.role!=='admin'||!sameOrigin(request)||(!localPreview&&!hosted)) return fail('Editing is unavailable in this environment.',403);
  const form=await request.formData().catch(()=>null);
  if (form?.get('action')!=='save') return fail('Unavailable on this plan.',403);
  let data;
  try { data=JSON.parse(form.get('fields')); } catch {return fail('Invalid fields.');}
  const route=form.get('route');
  const existing=(await inventory()).find(r=>r.route===route);
  const creating=form.get('new')==='true';
  if (creating && existing) return fail('That URL is already taken.',409);
  if (!existing && (!creating || !/^\/blogs\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(route))) return fail('Invalid page.',403);
  const kind=existing?.kind??'blogs';
  const blog=kind==='blogs';
  const file=existing?.file??'content'+route+'.json';
  const template={...seo,...(blog?blogDefaults:{}),...existing?.data};
  if (!data || typeof data!=='object'||Array.isArray(data)) return fail('Invalid content.');
  if (blog) {
    if (!['draft','review','published'].includes(data.status) || !practices.some(p=>p.slug===data.practice)) return fail('Check status and practice area.');
    if(data.publishAt!==null && (typeof data.publishAt!=='string'||!Number.isFinite(Date.parse(data.publishAt)))) return fail('Check the publication date.');
    template.publishAt=data.publishAt;
  }
  for(const key of Object.keys(data)) {
    if (!Object.hasOwn(template,key)||!fits(data[key],template[key])) return fail('Invalid field: '+key);
    if (!blog && ['status','publishAt','position','relatedPractices'].includes(key) && JSON.stringify(data[key])!==JSON.stringify(template[key])) return fail('Page settings are protected.',403);
  }
  data={...template,...data};
  if (!data.title?.trim() || (blog && data.status==='published'&&!data.body.trim())) return fail('Enter a title and article content before publishing.');
  const changes=[];
  for (const [id,asset] of form.entries()) {
    if (typeof asset==='string') continue;
    if (!/^upload-[a-f0-9-]+$/.test(id)||asset.size>5000000) return fail('Choose an image under 5 MB.');
    const bytes=Buffer.from(await asset.arrayBuffer());
    const ext=bytes[0]===255&&bytes[1]===216?'jpg':bytes.subarray(1,4).toString()==='PNG'?'png':bytes.subarray(8,12).toString()==='WEBP'?'webp':null;
    if (!ext) return fail('Use JPG, PNG or WebP.');
    const url='/content-images/editorial/'+randomUUID()+'.'+ext;
    const marker='/content-images/pending/'+id;
    const json=JSON.stringify(data);
    if(!json.includes(marker)) continue;
    data=JSON.parse(json.replaceAll(marker,url));
    changes.push({path:'public'+url,contents:bytes.toString('base64url')});
  }
  if(hosted){
    if(!creating && !isDeepStrictEqual(existing.data,JSON.parse(form.get('original')||'null')))return fail('Content changed. Reload before saving.',409);
    try{
      if(!await saveDocument(route,data,existing?.revision,changes))return fail('Content changed. Reload before saving.',409);
      return Response.json(summary({kind,route,data},true));
    }catch{return fail('Could not save the content. Please retry.',503);}
  }
  changes.push({path:file,contents:Buffer.from(JSON.stringify(data,null,2)+'\n').toString('base64url')});
  const saved=await changeState(async state=>{
    const current=await readContent(file);
    if (creating ? current!==null : !current || JSON.stringify(JSON.parse(Buffer.from(current,'base64url').toString()))!==form.get('original')) return false;
    await applyChanges(state,user.email,changes);
    return true;
  });
  return saved ? Response.json(summary({kind,route,data},true)) : fail('Content changed. Reload before saving.',409);
}
