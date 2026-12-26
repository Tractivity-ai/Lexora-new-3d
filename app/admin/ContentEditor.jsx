'use client';
import {useEffect,useRef,useState} from 'react';
import {practices} from '../../components/practiceContent';
import dynamic from 'next/dynamic';
const VisualEditor=dynamic(()=>import('./VisualEditor'),{ssr:false,loading:()=> <p>Loading editor...</p>});
import s from './Workspace.module.css';

const seo={seoTitle:'',seoDescription:'',focusKeyword:'',imageAlt:'',noindex:false,schemaEnabled:true};
const article={title:'',intro:'',category:'',image:'',body:'',author:'',reviewer:'',practice:'litigation',tags:[],status:'draft',publishAt:null};
const labels={title:'Title',intro:'Article summary',body:'Content',seoTitle:'Meta title',seoDescription:'Meta description',imageAlt:'Image alternative text',noindex:'Hide from search engines',focusKeyword:'Primary keyword',schemaEnabled:'Include structured data',image:'Cover image',detailImage:'Overview image',faqImage:'FAQ image',introImagePath:'Introduction image',work:'Page introduction',faq:'Frequently asked questions',bio:'Biography'};
const label=k=>labels[k]||k.replace(/([A-Z])/g,' $1').replace(/^./,x=>x.toUpperCase());
const slugify=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function Upload({onFile}){
  return <label className={s.secondary}>Upload image<input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
    const file=e.target.files[0];if(file)onFile(file);e.target.value='';
  }}/></label>;
}
function Text({name,value,change,upload}){
  const rich=['body','overview','introCopy','bio','copy','approachBody'].includes(name);
  const long=rich||name==="title"||name==="imageAlt"||/description|intro|summary|work|quote/i.test(name);
  const picture=['image','faqImage','detailImage','introImagePath'].includes(name);
  const Tag=long?'textarea':'input';
  return <div className={s.field}>
    <span>{label(name)} {name==='body'&&<small>{value.trim().split(/\s+/).filter(Boolean).length} words</small>}
      {['seoTitle','seoDescription'].includes(name)&&<small>{value.length} / {name==='seoTitle'?60:160}</small>}</span>
    {picture?null:rich?<VisualEditor label={label(name)} value={value} change={change} upload={upload} large={name==='body'}/>:
      <Tag aria-label={label(name)} value={value} rows={name==="title"||name==="imageAlt"?2:3} onChange={e=>change(name==="title"?e.target.value.replace(/\n/g," "):e.target.value)}/>}
    {picture&&<>
      {value&&/^(https?:\/\/|\/(?!\/))/i.test(value)&&<img className={s.imagePreview} src={upload.resolve(value)} alt="Selected image"/>}
      <Upload onFile={file=>{const url=upload(file);if(url)change(url);}}/>
      <details className={s.imageUrl}><summary>Use an image URL</summary><input aria-label={label(name)+' URL'} value={value} onChange={e=>change(e.target.value)}/></details>
    </>}
  </div>;
}
function Field({name,value,change,upload}){
  if(Array.isArray(value))return <details className={s.group}><summary>{label(name)} ({value.length})</summary>
    {value.map((item,i)=><Field key={i} name={name+' '+(i+1)} value={item} upload={upload} change={v=>change(value.map((x,j)=>i===j?v:x))}/>)}
  </details>;
  if(value&&typeof value==='object')return <div className={s.nested}>{Object.entries(value).map(([key,v])=>key!=='slug'&&<Field key={key} name={key==='copy'&&name==='reference'?'Reference URL':key} value={v} upload={upload} change={x=>change({...value,[key]:x})}/>)}</div>;
  if(typeof value==='boolean')return <label><input type="checkbox" checked={value} onChange={e=>change(e.target.checked)}/> {label(name)}</label>;
  return <Text name={name} value={value??''} change={change} upload={upload}/>;
}

export default function ContentEditor({record,onClose,onSave,onPreview,onDirty}){
  const blog=record.kind==='blogs', fresh=!record.route;
  const [fields,setFields]=useState(()=>({...(blog?article:{}),...record.fields,...Object.fromEntries(Object.entries(seo).map(([k,v])=>[k,record.fields?.[k]??v]))}));
  const [slug,setSlug]=useState(null);
  const [dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  useEffect(()=>{onDirty(dirty);},[dirty,onDirty]);
  useEffect(()=>{window.scrollTo(0,0);},[]);
  const files=useRef(new Map());
  const previews=useRef(new Map());
  function clearUploads(){
    previews.current.forEach(url=>URL.revokeObjectURL(url));
    previews.current.clear();files.current.clear();
  }
  useEffect(()=>clearUploads,[]);
  upload.resolve=src=>previews.current.get(src)||src;
  const route=record.route||'/blogs/'+(slug??slugify(fields.title));
  useEffect(()=>{
    if(!dirty)return;
    const warn=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  function update(k,v){setFields(prev=>({...prev,[k]:v}));setDirty(true);setNotice('');}
  function upload(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setNotice('Use a JPG, PNG or WebP image.');return;}
    if(file.size>4000000){setNotice('Choose an image smaller than 4 MB.');return;}
    const id='upload-'+crypto.randomUUID();
    const src='/content-images/pending/'+id;
    previews.current.set(src,URL.createObjectURL(file));
    files.current.set(id,file);return src;
  }
  const live=blog && fields.status==='published';
  const scheduled=Date.parse(fields.publishAt)>Date.now();
  async function save(e,action='save'){
    e.preventDefault();
    if(busy)return;
    if(!fields.title.trim())return setNotice('Add a title first.');
    if(fresh&&!/^\/blogs\/[a-z0-9]+(-[a-z0-9]+)*$/.test(route))return setNotice('Set a web address using letters, numbers and hyphens.');
    if(action==='publish'&&!fields.body.trim())return setNotice('Write your article before publishing.');
    if(action==='publish'&&!confirm(scheduled?'Schedule this article for '+new Date(fields.publishAt).toLocaleString()+'?':'Publish this article on the Blogs page now?'))return;
    if(action==='withdraw'&&!confirm('Move this post to drafts? It will no longer appear on the website.'))return;
    const next=action==='publish'?{...fields,status:'published'}:action==='withdraw'?{...fields,status:'draft',publishAt:null}:fields;
    setBusy(true);setNotice('');
    try{
      const payload=new FormData();
      payload.set('action','save');payload.set('route',route);payload.set('new',String(fresh));
      payload.set('original',JSON.stringify(record.fields||{}));payload.set('fields',JSON.stringify(next));
      let bytes=new Blob([payload.get('fields'),payload.get('original')]).size;
      files.current.forEach((file,key)=>{
        if(payload.get('fields').includes('/pending/'+key)){bytes+=file.size;payload.set(key,file);}
      });
      if(bytes>4200000)throw new Error('Keep this save under 4 MB. Add images in separate saves.');
      const res=await fetch('/api/admin/workspace',{method:'POST',body:payload});
      const result=await res.json();
      if(!res.ok)throw new Error(result.message||'Save failed. Please retry.');
      setFields(result.fields);setDirty(false);clearUploads();onSave(result);
      setNotice('');
      if(action==='preview')onPreview(result);
    }catch(error){setNotice(error.message);}finally{setBusy(false);}
  }
  const field=k=><Field key={k} name={k} value={fields[k]} change={v=>update(k,v)} upload={upload}/>;
  const hidden=['title','status','publishAt','position','relatedPractices','practice','tags','secondaryKeywords','relatedPosts','authorProfile','reviewerProfile','heroUpload','cover','introImage','updatedAt'];
  const extra=['secondaryKeywords','canonical','socialImage','socialTitle','socialDescription','noindex','schemaEnabled'];
  const main=blog?['body','intro']:Object.keys(fields).filter(k=>!hidden.includes(k)&&!(k in seo)&&!extra.includes(k)&&k!=='image');
  return <form onSubmit={save} className={s.editor} onKeyDown={e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')save(e);
  }}>
    <header className={s.header}>
      <div className={s.editTitle}>
        <button type="button" disabled={busy} className={s.back} onClick={()=>{if(!dirty||confirm('Discard unsaved changes?'))onClose();}}>Back to {blog?'blogs':'pages'}</button>
        <h1>{fresh?'New blog post':blog?'Edit article':'Edit page'}</h1>
      </div>
      <div className={s.headerActions}>
        <span role="status" className={s.saveState}>{busy?'Saving...':dirty?'Unsaved changes':fresh?'New draft':live?(scheduled?'Scheduled':'Published'):blog?'Saved '+fields.status:'Saved'}</span>
        {(!fresh||blog)&&<button type="button" className={s.secondary} disabled={busy} onClick={e=>{
          if(!dirty&&!fresh)onPreview(record);
          else if(blog&&!live)save(e,'preview');
          else setNotice('Save your changes before previewing.');
        }}>{(dirty||fresh)&&blog&&!live?'Save & preview':'Preview'}</button>}
        <button disabled={busy} className={blog&&!live?s.secondary:s.button}>{!blog?'Save changes':live?'Update post':fields.status==='review'?'Save review':'Save draft'}</button>
        {blog&&!live&&<button type="button" className={s.button} disabled={busy} onClick={e=>save(e,'publish')}>{scheduled?'Schedule':'Publish'}</button>}
      </div>
      {notice&&<p role="alert" className={s.notice}>{notice}</p>}
    </header>
    <fieldset disabled={busy} className={s.editGrid}>
      <section className={s.panel}>
        {field('title')}
        {fresh?<details className={s.address}><summary>{route||'/blogs/'}{!fields.title&&'your-article'} · Edit address</summary>
          <label className={s.field}>Web address after /blogs/<input value={route.slice(7)} onChange={e=>{setSlug(e.target.value);setDirty(true);setNotice('');}}/></label>
          <button type="button" className={s.back} onClick={()=>setSlug(null)}>Use title</button>
        </details>:<p className={s.address}>{route}</p>}
        {main.map(field)}
      </section>
      <div>
        {'image' in fields&&<section className={s.panel}>{field('image')}{field('imageAlt')}</section>}
        {blog&&<details className={s.panel}><summary>Article details</summary>
          {field('category')}{field('author')}{field('reviewer')}
          <label className={s.field}>Practice area<select value={fields.practice} onChange={e=>update('practice',e.target.value)}>{practices.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</select></label>
          <label className={s.field}>Tags, separated by commas<input defaultValue={fields.tags?.join(', ')} onChange={e=>update('tags',e.target.value.split(',').map(t=>t.trim()).filter(Boolean))}/></label>
        </details>}
        <details className={s.panel}><summary>Search appearance</summary>
          {field('seoTitle')}{field('seoDescription')}{field('focusKeyword')}
          <details className={s.group}><summary>Advanced options</summary>{extra.filter(k=>k in fields).map(field)}</details>
        </details>
        {blog&&<details className={s.panel} open={scheduled}><summary>Publishing options</summary>
          <label className={s.field}>Publish on (optional)<input type="datetime-local" value={fields.publishAt?.slice(0,16)||''} onChange={e=>update('publishAt',e.target.value||null)}/></label>
          {live?<button type="button" className={s.secondary} onClick={e=>save(e,'withdraw')}>Move to drafts</button>:<label><input type="checkbox" checked={fields.status==='review'} onChange={e=>update('status',e.target.checked?'review':'draft')}/> Mark for review</label>}
        </details>}
      </div>
    </fieldset>
  </form>;
}
