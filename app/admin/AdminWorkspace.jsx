'use client';
import { useEffect, useState } from 'react';
import ContentEditor from './ContentEditor';
import styles from './Workspace.module.css';

const pro = ['SEO audit', 'Leads', 'Analytics'];
function Button({children,onClick,secondary=false,disabled=false}) {return <button type="button" className={secondary?styles.secondary:styles.button} onClick={onClick} disabled={disabled}>{children}</button>}
function Link({href,children}) {return <a className={styles.secondary} href={href}>{children}</a>}
function Status({value}) {return <span className={styles.badge} data-value={value}>{value}</span>}
function Table({head,rows}) {return <div className={styles.tableWrap}><table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j} data-label={head[j]}>{cell}</td>)}</tr>)}</tbody></table>{!rows.length&&<p className={styles.empty}>No records to display.</p>}</div>}

export default function AdminWorkspace() {
  const [data,setData] = useState(null);
  const [active,setActive] = useState('Pages');
  const [filter,setFilter] = useState('');
  const [preview,setPreview] = useState(null);
  const [device,setDevice] = useState('desktop');
  const [dirty,setDirty]=useState(false);
  const [editing,setEditing] = useState(null);
  const [error,setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/workspace',{cache:'no-store',signal:controller.signal})
      .then(async response => {
        if (response.status === 401) return window.location.replace('/admin/login');
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (result.user.role === 'writer') setActive('Blogs');
        setData(result);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  },[]);
  useEffect(() => {
    if (!preview) return;
    const close = event => { if (event.key === 'Escape') setPreview(null); };
    window.addEventListener('keydown',close);
    return () => window.removeEventListener('keydown',close);
  },[preview]);

  if (!data) return <main className={styles.loading}>
    <img src="/media/logo.png" width="180" alt="Lexora"/>
    {error ? <Button onClick={()=>location.reload()}>Retry loading workspace</Button> : 'Loading content…'}
  </main>;

  const {user,records} = data;
  const blogs = active === 'Blogs';
  const tabs = user.role === 'writer' ? ['Blogs'] : ['Pages','Blogs'];
  const navigate = tab => {
    if (editing && dirty && !confirm('Leave the editor? Unsaved changes will be lost.')) return;
    setDirty(false); setEditing(null); setActive(tab); setFilter(''); };
  const items = records.filter(r => (r.kind === 'blogs') === blogs &&
    [r.heading,r.route,r.keyword].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));

  return <main className={styles.workspace} data-demo={user.role==='demo'?'true':undefined}>
    <aside className={styles.sidebar}>
      <a href="/admin" className={styles.brand}><img src="/media/logo.png" width="174" alt="Lexora"/><span>CONTENT MANAGEMENT</span></a>
      <nav aria-label="Admin navigation">
        {tabs.map(tab => <button key={tab} data-active={active===tab} aria-current={active===tab?'page':undefined} onClick={()=>navigate(tab)}>{tab}</button>)}
        {pro.map(tab => <button key={tab} disabled title="Requires Lexora Pro">{tab}<span className={styles.counter}>PRO</span></button>)}
      </nav>
      <div className={styles.sidebarBottom}><span>{user.email}</span>
        <form action="/api/admin/logout" method="POST"><button className={styles.signout}>Sign out</button></form>
      </div>
    </aside>
    <div className={styles.main}>
      {editing ? <ContentEditor onDirty={setDirty}  record={editing}
        onClose={()=>{setDirty(false);setEditing(null);}}
        onPreview={r=>{setPreview({title:r.heading,url:'/admin/preview?route='+encodeURIComponent(r.route)});setDevice('desktop');}}
        onSave={r=>{
          setData(prev=>({...prev,records:[r,...prev.records.filter(item=>item.route!==r.route)]}));
          setEditing(r);
        }}/> : <>
      <header className={styles.header}>
        <div><span className={styles.overline}>LEXORA / CONTENT</span><h1>{blogs?'Blogs':'Internal pages'}</h1></div>
        <div className={styles.headerActions}>
          <Link href={blogs?'/blogs':'/cinematic'}>{blogs?'View blogs':'View website'}</Link>
          {blogs && user.role==='admin' && <Button onClick={()=>setEditing({kind:'blogs'})}>New blog post</Button>}
        </div>
      </header>
      {user.role==='demo' && <p className={styles.notice}>Read-only preview</p>}
      <p className={styles.intro}>{blogs?'Published posts appear on Blogs & Insights once their publish date arrives. Drafts stay private.':'Edit text and images within the existing page layouts. The cinematic homepage is protected.'}</p>
      <input type="search" className={styles.input} aria-label="Search content" placeholder={blogs?'Search articles or keywords':'Search internal pages'} value={filter} onChange={e=>setFilter(e.target.value)}/>
      <section className={styles.panel}>
        <Table head={blogs?['Article','Status','Basic SEO','Actions']:['Page','Actions']} rows={items.map(r=>{
          const title = <div><strong>{r.heading}</strong><small className={styles.sub}>{r.route}</small></div>;
          const actions = <div className={styles.rowActions}>
            <Button secondary onClick={()=>{setPreview({title:r.heading,url:'/admin/preview?route='+encodeURIComponent(r.route)});setDevice('desktop');}}>Preview</Button>
            {user.role==='admin' && <Button onClick={()=>setEditing(r)}>Edit</Button>}
          </div>;
          if (!blogs) return [title,actions];
          return [title,<Status value={r.status==='published' && Date.parse(r.publishAt)>Date.now()?'scheduled':r.status}/>,
            <div>{r.words} words · {r.noindex?'Noindex':'Indexable'}
              <small className={styles.sub}>Meta title {r.titleLength} / 60 · Description {r.descriptionLength} / 160</small>
              <small className={styles.sub}>Keyword: {r.keyword||'Unset'}</small>
            </div>, actions];
        })}/>
      </section>
      </>}
    </div>
    {preview&&<div className={styles.modal} role="dialog" aria-modal="true" aria-label="Page preview"><div className={styles.previewHeader}><strong>{preview.title}</strong><div className={styles.rowActions}><Button secondary onClick={()=>setDevice('desktop')}>Desktop</Button><Button secondary onClick={()=>setDevice('mobile')}>Mobile</Button><Button onClick={()=>setPreview(null)}>Close</Button></div></div><div className={styles.frameBox}><iframe title={preview.title} src={preview.url} className={device==='mobile'?styles.mobileFrame:styles.desktopFrame}/></div></div>}
  </main>;
}
