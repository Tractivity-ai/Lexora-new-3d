'use client';
import {useEffect,useRef,useState} from 'react';
import {EditorState, Selection} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {baseKeymap,chainCommands,exitCode,lift,setBlockType,toggleMark,wrapIn} from 'prosemirror-commands';
import {wrapInList,splitListItem,liftListItem,sinkListItem} from 'prosemirror-schema-list';
import {history,undo,redo} from 'prosemirror-history';
import {keymap} from 'prosemirror-keymap';
import 'prosemirror-view/style/prosemirror.css';
import {schema,parse,serializer} from './visualDocument';
import s from './Workspace.module.css';

const {marks,nodes}=schema;
function createState(value){
  return EditorState.create({doc:parse(value),plugins:[history(),keymap({
    'Mod-z':undo,'Mod-y':redo,'Mod-Shift-z':redo,
    'Mod-b':toggleMark(marks.strong),'Mod-i':toggleMark(marks.em),'Mod-u':toggleMark(marks.underline),
    Enter:splitListItem(nodes.list_item),Tab:sinkListItem(nodes.list_item),'Shift-Tab':liftListItem(nodes.list_item),
    'Shift-Enter':chainCommands(exitCode,(state,dispatch)=>{
      dispatch(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
      return true;
    })
  }),keymap(baseKeymap)]});
}
function inside(state,type){
  const pos=state.selection.$from;
  for(let i=pos.depth;i>0;i--)if(pos.node(i).type===type)return true;
  return false;
}
function selectedMark(state,type){
  const {from,to,$from,empty}=state.selection;
  return empty?!!type.isInSet(state.storedMarks||$from.marks()):state.doc.rangeHasMark(from,to,type);
}
function safe(src){return /^(https?:\/\/|\/(?!\/)|#|mailto:|tel:)/i.test(src);}
function editLink(state,dispatch){
  const {from,to,empty}=state.selection;
  const href=window.prompt('Link URL. Leave empty to remove the selected link.',marks.link.isInSet(state.selection.$from.marks())?.attrs.href||'https://')?.trim();
  if(href===undefined)return;
  if(href && !safe(href))return window.alert('Enter a full web address or a site path beginning with /.');
  const tr=state.tr.removeMark(from,to,marks.link);
  if(href){
    if(empty)tr.insertText(href,from);
    tr.addMark(from,empty?from+href.length:to,marks.link.create({href}));
  }
  dispatch(tr.scrollIntoView());
}
function tools(state){
  const parent=state.selection.$from.parent;
  return [
    ['Undo',undo],['Redo',redo],
    ['Paragraph',setBlockType(nodes.paragraph),parent.type===nodes.paragraph],
    ...[2,3,4].map(level=>['H'+level,setBlockType(nodes.heading,{level}),parent.type===nodes.heading&&parent.attrs.level===level]),
    ...[['Bold',marks.strong],['Italic',marks.em],['Underline',marks.underline]].map(([name,type])=>[name,toggleMark(type),selectedMark(state,type)]),
    ...[['List',nodes.bullet_list],['Numbered',nodes.ordered_list]].map(([name,type])=>[name,inside(state,type)?liftListItem(nodes.list_item):wrapInList(type),inside(state,type)]),
    ['Quote',inside(state,nodes.blockquote)?lift:wrapIn(nodes.blockquote),inside(state,nodes.blockquote)],
    ['Link',editLink,selectedMark(state,marks.link)]
  ];
}

export default function VisualEditor({value,change,upload,label,large}){
  const host=useRef(null),view=useRef(null),picker=useRef(null);
  const latest=useRef({change,upload}),last=useRef(value);
  const [state,setState]=useState(null);
  latest.current={change,upload};
  function addImage(file){
    const editor=view.current;
    if(!file||!editor||host.current.closest('fieldset')?.disabled)return;
    const src=latest.current.upload(file);
    if(!src)return;
    const alt=file.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' ');
    const tr=editor.state.tr;
    if(!tr.selection.empty)tr.setSelection(Selection.near(tr.doc.resolve(tr.selection.to)));
    tr.replaceSelectionWith(nodes.image.create({src,alt}));
    editor.dispatch(tr.scrollIntoView());
    editor.focus();
  }
  useEffect(()=>{
    const editor=new EditorView(host.current,{
      state:createState(last.current),
      attributes:{role:'textbox','aria-label':label,'aria-multiline':'true',spellcheck:'true'},

      nodeViews:{
        image(node){
          const dom=document.createElement('img');
          const {src,alt,title}=node.attrs;
          if(safe(src))dom.src=latest.current.upload.resolve(src);
          dom.alt=alt||'';dom.title=title||alt||'';
          return {dom};
        }
      },
      handlePaste(_,event){
        const file=event.clipboardData?.files[0];
        if(!file?.type.startsWith('image/'))return false;
        addImage(file);return true;
      },
      handleDrop(_,event){
        const file=event.dataTransfer?.files[0];
        if(!file?.type.startsWith('image/'))return false;
        const pos=editor.posAtCoords({left:event.clientX,top:event.clientY});
        if(pos)editor.dispatch(editor.state.tr.setSelection(Selection.near(editor.state.doc.resolve(pos.pos))));
        addImage(file);return true;
      },
      dispatchTransaction(tr){
        if(tr.docChanged&&host.current?.closest('fieldset')?.disabled)return;
        const next=editor.state.apply(tr);
        editor.updateState(next);setState(next);
        if(tr.docChanged){
          last.current=serializer.serialize(next.doc);
          latest.current.change(last.current);
        }
      }
    });
    view.current=editor;setState(editor.state);
    return ()=>{editor.destroy();view.current=null;};
  },[label]);
  useEffect(()=>{
    if(value===last.current)return;
    last.current=value;
    const next=createState(value);
    view.current.updateState(next);setState(next);
  },[value]);
  const selection=state?.selection;
  const image=selection?.node?.type===nodes.image?selection.node:null;
  const options=state?tools(state):[];
  const blocks=options.slice(2,6);
  const run=command=>{
    const editor=view.current;
    command(editor.state,editor.dispatch,editor);
    editor.focus();
  };
  return <div className={s.visual} data-large={large}>
    <div className={s.tools} role="group" aria-label={label+' formatting'}>
      <select aria-label="Text style" value={Math.max(0,blocks.findIndex(t=>t[2]))} onChange={e=>run(blocks[e.target.value][1])}>
        {blocks.map(([title],i)=><option key={title} value={i}>{i?'Heading '+(i+1):'Normal text'}</option>)}
      </select>
      {options.filter(item=>!blocks.includes(item)).map(([title,command,active])=><button key={title} title={title} aria-label={title} type="button" aria-pressed={active}
        onMouseDown={e=>e.preventDefault()} onClick={()=>run(command)}>{({Bold:<b>B</b>,Italic:<i>I</i>,Underline:<u>U</u>,Undo:'↶',Redo:'↷',Numbered:'1. List',List:'• List'})[title]||title}</button>)}
      <button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>picker.current.click()}>Add image</button>
      <input ref={picker} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{addImage(e.target.files[0]);e.target.value='';}}/>
      {image&&<button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>{
        const alt=window.prompt('Image description',image.attrs.alt||'');
        if(alt!==null)view.current.dispatch(state.tr.setNodeMarkup(selection.from,null,{...image.attrs,alt}));
      }}>Edit image description</button>}
    </div>
    <div ref={host}/>
  </div>;
}
