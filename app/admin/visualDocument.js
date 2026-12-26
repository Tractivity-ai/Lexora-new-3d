import MarkdownIt from 'markdown-it';
import {Schema} from 'prosemirror-model';
import {schema as base, MarkdownParser, MarkdownSerializer, defaultMarkdownParser, defaultMarkdownSerializer} from 'prosemirror-markdown';

// Keep existing Markdoc articles readable by the public site.
export const schema = new Schema({
  nodes:base.spec.nodes.append({
    table:{group:'block',content:'row+',isolating:true,toDOM:()=>['table',['tbody',0]],parseDOM:[{tag:'table'}]},
    row:{content:'cell+',toDOM:()=>['tr',0],parseDOM:[{tag:'tr'}]},
    cell:{content:'inline*',isolating:true,toDOM:()=>['td',0],parseDOM:[{tag:'td'},{tag:'th'}]},
  }),
  marks:base.spec.marks.append({
    underline:{parseDOM:[{tag:'u'},{style:'text-decoration=underline'}],toDOM:()=>['u',0]},
  })
});
const md = new MarkdownIt('commonmark',{html:false});
md.inline.ruler.before('text','underline',(state,silent)=>{
  const hit=/^\{%\s*(\/?)underline\s*%\}/.exec(state.src.slice(state.pos));
  if(!hit)return false;
  if(!silent)state.push(hit[1]?'underline_close':'underline_open','u',hit[1]?-1:1);
  state.pos+=hit[0].length;
  return true;
});
const parser=new MarkdownParser(schema,md,{...defaultMarkdownParser.tokens,underline:{mark:'underline'}});
export function parse(value){
  const blocks=[];
  for(const [index,part] of value.split(/\{%\s*table\s*%\}([\s\S]*?)\{%\s*\/table\s*%\}/g).entries()){
    if(!part.trim())continue;
    if(index%2===0)parser.parse(part).forEach(node=>blocks.push(node));
    else {
      const rows=part.trim().split(/\n\s*---+\s*\n/).map(row=>{
        const cells=row.trim().split(/\n\s*[-*]\s+/).map(cell=>{
          const text=cell.replace(/^[-*]\s+/,'').replace(/\n/g,' ');
          return schema.nodes.cell.create(null,parser.parse('x '+text).firstChild.content.cut(2));
        });
        return schema.nodes.row.create(null,cells);
      });
      blocks.push(schema.nodes.table.create(null,rows));
    }
  }
  return schema.topNodeType.createAndFill(null,blocks);
}
export const serializer=new MarkdownSerializer({
  ...defaultMarkdownSerializer.nodes,
  table(state,node){
    state.write('{% table %}\n');
    node.forEach((row,_,i)=>{
      if(i)state.write('---\n');
      row.forEach(cell=>{state.write('- ');state.renderInline(cell);state.write('\n');});
    });
    state.write('{% /table %}');
    state.closeBlock(node);
  }
},{...defaultMarkdownSerializer.marks,underline:{open:'{% underline %}',close:'{% /underline %}',expelEnclosingWhitespace:true}});
