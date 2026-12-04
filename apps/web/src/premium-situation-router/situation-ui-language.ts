import { languageContextKey } from '../i18n/language-context';

/** UI notification only: listeners must not rewrite operational cases or other language roles. */
export const situationUiLanguageEvent = 'agm-operational-ui-language';
export function isSituationLanguageStorageEvent(event: StorageEvent) {
  return event.key === languageContextKey || event.key === null;
}

const textControls='textarea, input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="search"], input[type="date"], input[type="time"], input[type="datetime-local"], input[type="month"], input[type="week"]';
/** A language-only redraw keeps unsaved text in DOM memory, never in the case or storage. */
export function redrawSituationText(root:HTMLElement,render:()=>void) {
  const drafts=[...root.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>(textControls)].map(input=>({
    value:input.value,focused:input===document.activeElement,
    start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,
  }));
  // Removing a focused dirty input can synchronously emit change on the old DOM.
  // That event must not commit a case or re-enter render during a UI-only refresh.
  // The guard exists only for this synchronous replacement; later user edits work normally.
  const suppressReplacementEvent=(event:Event)=>event.stopImmediatePropagation();
  root.addEventListener('change',suppressReplacementEvent,true);
  root.addEventListener('input',suppressReplacementEvent,true);
  try {
    render();
    [...root.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>(textControls)].forEach((input,index)=>{
      const draft=drafts[index];if(!draft)return;
      input.value=draft.value;
      if(draft.focused){
        input.focus({preventScroll:true});
        if(draft.start!==null&&draft.end!==null){
          try{input.setSelectionRange(draft.start,draft.end,draft.direction??undefined);}catch{/* Date/number inputs do not expose a text selection. */}
        }
      }
    });
  } finally {
    root.removeEventListener('change',suppressReplacementEvent,true);
    root.removeEventListener('input',suppressReplacementEvent,true);
  }
}

const childFlows='agm-after-field-batch, agm-road-control, agm-field-test-batch, agm-required-document';
/** Refresh translated outer markup while retaining connected operational child instances.
 * Other subtrees are replaced, so render-time listeners are bound exactly once.
 * This is only used for a language change, where operational structure stays identical. */
export function renderSituationLanguageMarkup(root:HTMLElement,html:string) {
  redrawSituationText(root,()=>renderOuterLanguageMarkup(root,html));
}

function renderOuterLanguageMarkup(root:HTMLElement,html:string) {
  if(!root.querySelector(childFlows)){root.innerHTML=html;return;}
  const template=document.createElement('template');template.innerHTML=html;
  const holdsFlow=(node:Node)=>node instanceof Element&&(node.matches(childFlows)||Boolean(node.querySelector(childFlows)));
  const same=(left:Node|undefined,right:Node)=>Boolean(left&&left.nodeType===right.nodeType&&left.nodeName===right.nodeName);
  const patch=(target:Node,incoming:Node)=>{
    let index=0;
    for(const next of [...incoming.childNodes]){
      let current=target.childNodes[index];
      if(holdsFlow(next)){
        // A newly visible persistence notice may shift the outer container by one position.
        while(current&&!same(current,next)&&!holdsFlow(current)){target.removeChild(current);current=target.childNodes[index];}
        if(!current||!same(current,next))throw new Error('OPERATIONAL_UI_STRUCTURE_CHANGED');
        if(current instanceof Element&&current.matches(childFlows)){index++;continue;}
        if(current instanceof Element&&next instanceof Element){
          for(const attribute of [...current.attributes])if(!next.hasAttribute(attribute.name))current.removeAttribute(attribute.name);
          for(const attribute of [...next.attributes])current.setAttribute(attribute.name,attribute.value);
        }
        patch(current,next);
      }else if(current&&holdsFlow(current)){
        target.insertBefore(next.cloneNode(true),current);
      }else if(current){target.replaceChild(next.cloneNode(true),current);}
      else target.appendChild(next.cloneNode(true));
      index++;
    }
    while(target.childNodes.length>index){const extra=target.childNodes[index]!;if(holdsFlow(extra))throw new Error('OPERATIONAL_UI_STRUCTURE_CHANGED');target.removeChild(extra);}
  };
  patch(root,template.content);
}
