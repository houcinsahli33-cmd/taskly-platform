'use strict';
(() => {
  const footer=document.querySelector('.tmv3-table-footer');
  const count=document.getElementById('tmv3-visible-count');
  if(!footer||!count)return;
  const nav=document.createElement('nav');nav.className='tmv3-numbered-pagination';nav.setAttribute('aria-label','Pages des boites de messagerie');footer.append(nav);
  let rows=[],page=1,filterKey='';
  const pageSize=3;
  function button(label,text,target,disabled=false,current=false){
    const b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=disabled;b.setAttribute('aria-label',label);
    if(current)b.setAttribute('aria-current','page');
    b.addEventListener('click',()=>{page=target;render();nav.querySelector?.('[aria-current="page"]')?.focus();});nav.append(b);
  }
  function render(){
    const pages=Math.max(1,Math.ceil(rows.length/pageSize));page=Math.max(1,Math.min(page,pages));
    const start=(page-1)*pageSize,end=Math.min(start+pageSize,rows.length);
    rows.forEach((row,index)=>{row.hidden=index<start||index>=end;});
    count.textContent=`Affichage de ${rows.length?start+1:0} à ${end} sur ${rows.length} résultat${rows.length===1?'':'s'}`;
    nav.replaceChildren();button('Page precedente','‹',page-1,page===1);
    const numbers=new Set([1,pages]);for(let i=Math.max(1,page-1);i<=Math.min(pages,page+1);i++)numbers.add(i);
    let previous=0;
    for(const number of [...numbers].sort((a,b)=>a-b)){
      if(previous&&number-previous>1){const dots=document.createElement('span');dots.textContent='…';dots.setAttribute('aria-hidden','true');nav.append(dots);}
      button('Page '+number,String(number),number,false,number===page);previous=number;
    }
    button('Page suivante','›',page+1,page===pages);
  }
  window.TasklyAdminMailboxPagination={
    setRows(nextRows,key){if(key!==filterKey){page=1;filterKey=key;}rows=nextRows;render();},
    async loadAll(base){
      let cursor=0,first=null;const seen=new Set(),all=new Map();
      while(true){
        if(seen.has(String(cursor)))throw new Error('Pagination des boites incoherente.');seen.add(String(cursor));
        const data=await window.requeteAPI(base+'?after='+encodeURIComponent(cursor));if(!first)first=data;
        for(const row of data.demandes||[])all.set(String(row.user_id),row);
        if(data.next==null)return {...first,demandes:[...all.values()],next:null};
        if(!/^[1-9][0-9]*$/.test(String(data.next))||Number(data.next)<=Number(cursor))throw new Error('Pagination des boites invalide.');
        cursor=data.next;
      }
    }
  };
  render();
})();
