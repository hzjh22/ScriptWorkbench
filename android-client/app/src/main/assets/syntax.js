'use strict';
// Lightweight display layer only. The native textarea owns input, selection and undo.
const keywords = new Set(('and as assert async await break class continue def del elif else except '+
  'False finally for from global if import in is lambda None nonlocal not or pass raise return '+
  'True try while with yield').split(' '));
const token = /#[^\n]*|'''|"""|'|"|[a-zA-Z_]\w*|\d+(?:\.\d+)?/g;
function highlightPython(source, layer) {
  layer.hidden=true;
  layer.replaceChildren();
  if(!source || source.length>32768 || matchMedia('(forced-colors: active)').matches)return;
  const fragment=document.createDocumentFragment();
  let start=0, match;
  token.lastIndex=0;
  while((match=token.exec(source))){
    const value=match[0];
    let kind;
    if(value[0]==='#')kind='comment';
    else if(value[0]==="'"||value[0]==='"'){
      kind='string';
      let i=token.lastIndex;
      while(i<source.length){
        if(source.startsWith(value,i)){i+=value.length;break;}
        if(value.length===1&&source[i]==='\n')break;
        i+=source[i]==='\\'?2:1;
      }
      token.lastIndex=Math.min(source.length,i);
    }else if(keywords.has(value))kind='keyword';
    else if(/^\d/.test(value))kind='number';
    else if(source[token.lastIndex]==='(')kind='call';
    else continue;
    const span=document.createElement('span');
    span.className=kind;
    span.textContent=source.slice(match.index,token.lastIndex);
    fragment.append(source.slice(start,match.index),span);
    start=token.lastIndex;
    if(fragment.childNodes.length>3000)return;
  }
  fragment.append(source.slice(start)+'\n');
  layer.append(fragment);
  layer.hidden=false;
}
