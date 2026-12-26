'use strict';
const byId=id=>document.getElementById(id);
const topics=[...document.querySelectorAll('[data-filter]')];
const rows=[...document.querySelectorAll('[data-topics]')];
const query=byId('query');
const local=location.protocol==='file:';
function normalize(text){
  return text.toLowerCase().replaceAll('π',' pi ').replaceAll('κ',' kappa ').replace(/[^a-z0-9]+/g,'');
}
function filter(topic,remember){
  let count=0;
  const term=normalize(query.value);
  for(const button of topics)button.setAttribute('aria-pressed',String(button.dataset.filter===topic));
  for(const row of rows){
    const choices=row.dataset.topics.split(' ');
    const fits=topic==='all'||choices.includes(topic);
    const names=topics.filter(b=>choices.includes(b.dataset.filter)).map(b=>b.textContent).join(' ');
    row.hidden=!fits||!normalize(row.textContent+names).includes(term);
    if(!row.hidden)count++;
    const more=row.querySelector('details');
    const hits=[...row.querySelectorAll('.views a')].filter(a=>term&&normalize(a.textContent).includes(term));
    for(const a of row.querySelectorAll('.views a'))a.classList.toggle('match',hits.includes(a));
    if(more)more.open=hits.some(a=>more.contains(a))||(!term&&topic==='physics');
  }
  byId('count').textContent=count+' '+(count===1?'project':'projects');
  byId('empty').hidden=count!==0;
  if(remember){
    const url=new URL(location.href);
    url.hash='';
    if(topic==='all')url.searchParams.delete('topic');else url.searchParams.set('topic',topic);
    if(query.value)url.searchParams.set('q',query.value);else url.searchParams.delete('q');
    if(local){
      url.hash=url.search.slice(1);
      url.search='';
    }
    if(url.href!==location.href)history[remember+'State'](null,'',url);
  }
}
function restore(){
  const url=new URL(location.href);
  const params=local?new URLSearchParams(url.hash.slice(1)):url.searchParams;
  const choice=params.get('topic');
  query.value=(params.get('q')||'').slice(0,80);
  filter(topics.some(b=>b.dataset.filter===choice)?choice:'all');
}
if(query){
  byId('tools').hidden=false;
  for(const button of topics)button.addEventListener('click',()=>filter(button.dataset.filter,'push'));
  query.addEventListener('input',()=>filter(topics.find(b=>b.getAttribute('aria-pressed')==='true').dataset.filter,'replace'));
  byId('reset').addEventListener('click',()=>{query.value='';filter('all','push');query.focus()});
  window.addEventListener('popstate',restore);
  window.addEventListener('pageshow',restore);
  restore();
}
const chapters=[...document.querySelectorAll('.chapter')];
if(chapters.length){
  const links=[...document.querySelectorAll('#contents a[href^="#"]')];
  function mark(){
    const atBottom=scrollY+innerHeight>=document.documentElement.scrollHeight-3;
    const current=atBottom?chapters.at(-1):chapters.filter(c=>c.getBoundingClientRect().top<=innerHeight*.22).at(-1)||chapters[0];
    for(const a of links){
      if(a.hash==='#'+current.id)a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
  }
  window.addEventListener('scroll',mark,{passive:true});
  window.addEventListener('resize',mark);
  mark();
}
