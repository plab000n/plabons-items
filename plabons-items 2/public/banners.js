(()=>{
const db=supabaseClient, store=()=>db.storage.from("banners");
const src=p=>store().getPublicUrl(p).data.publicUrl;
const el=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};
const main=document.querySelector("main");
const hero=el("section",{className:"banners hidden"}), strip=el("section",{className:"banners hidden"});
main.prepend(hero,strip);
const timers=new Map();

function slide(b){
  const pic=el("picture");
  if(b.mobile_path)pic.append(el("source",{media:"(max-width:649px)",srcset:src(b.mobile_path)}));
  pic.append(el("img",{src:src(b.image_path),alt:b.title}));
  const text=el("div",{className:"banner-text"},el("strong",{textContent:b.title}),el("span",{textContent:b.description||""}));
  if(b.url&&b.cta)text.append(el("span",{className:"banner-cta",textContent:b.cta}));
  return el(b.url?"a":"div",b.url?{href:b.url}:{},pic,text);
}
function render(box,list){
  clearTimeout(timers.get(box));box.replaceChildren();box.classList.toggle("hidden",!list.length);
  if(!list.length)return;
  const slides=list.map(slide),dots=el("div",{className:"dots"});let at=0;
  const show=n=>{
    clearTimeout(timers.get(box));at=(n+list.length)%list.length;
    slides.forEach((s,i)=>s.hidden=i!==at);
    [...dots.children].forEach((d,i)=>d.setAttribute("aria-current",i===at));
    if(list.length>1&&!matchMedia("(prefers-reduced-motion: reduce)").matches)timers.set(box,setTimeout(()=>show(at+1),list[at].seconds*1000));
  };
  box.append(...slides);
  if(list.length>1){
    list.forEach((b,i)=>dots.append(el("button",{type:"button",ariaLabel:"Banner "+(i+1),onclick:()=>show(i)})));
    box.append(el("div",{className:"banner-nav"},el("button",{type:"button",textContent:"‹",ariaLabel:"Previous banner",onclick:()=>show(at-1)}),dots,el("button",{type:"button",textContent:"›",ariaLabel:"Next banner",onclick:()=>show(at+1)})));
  }
  show(0);
}
async function load(){
  const {data,error}=await db.from("banners").select("*").order("position").order("id");
  if(error){console.warn("Banners not loaded:",error.message);return [];}
  const now=Date.now(),live=data.filter(b=>b.active&&(!b.starts_at||Date.parse(b.starts_at)<=now)&&(!b.ends_at||Date.parse(b.ends_at)>now));
  render(hero,live.filter(b=>b.placement==="hero"));render(strip,live.filter(b=>b.placement==="strip"));
  return data;
}

// Admin manager
const f={},form=el("div");
const add=(key,label,input)=>{f[key]=input;form.append(el("label",{className:"field"},label,input));};
const inp=type=>el("input",{type});
add("title","Title",inp("text"));add("description","Description (optional)",el("textarea"));
add("url","Destination link (https://...)",inp("url"));add("cta","Button text (optional)",inp("text"));
add("placement","Placement",el("select",{},new Option("Main hero slider","hero"),new Option("Horizontal strip","strip")));
add("image","Desktop image or GIF (max 8 MB)",inp("file"));add("mobile","Mobile image or GIF (optional)",inp("file"));
const preview=el("div",{className:"thumbs"});form.append(preview);
for(const k of ["image","mobile"]){f[k].accept="image/gif,image/jpeg,image/png,image/webp";f[k].onchange=()=>preview.replaceChildren(...[f.image,f.mobile].flatMap(i=>[...i.files]).map(x=>el("img",{src:URL.createObjectURL(x),alt:"Preview"})));}
add("position","Display order (lowest first)",inp("number"));add("seconds","Slide duration (seconds)",inp("number"));
add("starts_at","Start (optional)",inp("datetime-local"));add("ends_at","Expiry (optional)",inp("datetime-local"));
add("active","Status",el("select",{},new Option("Active","true"),new Option("Inactive","false")));
const msg=el("p",{className:"muted",role:"status"}),list=el("div");
let editing=null;
const local=v=>v?new Date(Date.parse(v)-new Date(v).getTimezoneOffset()*60000).toISOString().slice(0,16):"";
function fill(b){
  editing=b;preview.replaceChildren(...[b?.image_path,b?.mobile_path].filter(Boolean).map(p=>el("img",{src:src(p),alt:"Current"})));
  f.image.value=f.mobile.value="";
  for(const k of ["title","description","url","cta"])f[k].value=b?.[k]||"";
  f.placement.value=b?.placement||"hero";f.position.value=b?.position??0;f.seconds.value=b?.seconds??5;
  f.starts_at.value=local(b?.starts_at);f.ends_at.value=local(b?.ends_at);f.active.value=String(b?.active??true);
  save.textContent=b?"Save changes":"Create banner";
}
const save=el("button",{type:"button",onclick:async()=>{
  const title=f.title.value.trim();
  if(!title||(!editing&&!f.image.files[0]))return msg.textContent="Add a title and a desktop image.";
  save.disabled=true;msg.textContent="Saving...";const uploaded=[];
  try{
    const up=async file=>{if(!file)return;const path=`${crypto.randomUUID()}.${file.type.split("/")[1]}`;const {error}=await store().upload(path,file);if(error)throw error;uploaded.push(path);return path;};
    const image=await up(f.image.files[0]),mobile=await up(f.mobile.files[0]);
    const iso=v=>v?new Date(v).toISOString():null;
    const row={title,description:f.description.value.trim()||null,url:f.url.value.trim()||null,cta:f.cta.value.trim()||null,placement:f.placement.value,position:+f.position.value||0,seconds:+f.seconds.value||5,starts_at:iso(f.starts_at.value),ends_at:iso(f.ends_at.value),active:f.active.value==="true",...(image&&{image_path:image}),...(mobile&&{mobile_path:mobile})};
    const q=db.from("banners");const {error}=await(editing?q.update(row).eq("id",editing.id):q.insert(row)).select().single();
    if(error)throw error;
    const old=[image&&editing?.image_path,mobile&&editing?.mobile_path].filter(Boolean);if(old.length)await store().remove(old);
    fill(null);msg.textContent="Banner saved.";await manage();
  }catch(e){if(uploaded.length)await store().remove(uploaded);msg.textContent="Could not save: "+e.message;}
  save.disabled=false;
}});
async function manage(){
  const data=await load();
  list.replaceChildren(...data.map(b=>el("div",{className:"collection-admin-row"},
    el("span",{textContent:`${b.title} (${b.placement}, order ${b.position}${b.active?"":", inactive"})`}),
    el("button",{type:"button",textContent:"Edit",onclick:()=>fill(b)}),
    el("button",{type:"button",textContent:"Delete",className:"danger",onclick:async()=>{
      if(!confirm(`Delete banner "${b.title}"?`))return;
      const {error}=await db.from("banners").delete().eq("id",b.id).select().single();
      if(error)return msg.textContent="Could not delete: "+error.message;
      await store().remove([b.image_path,b.mobile_path].filter(Boolean));fill(null);await manage();}}))));
}
document.getElementById("admin-tools").append(el("h3",{textContent:"Banner & Campaign Manager"}),form,
  el("div",{className:"button-row"},save,el("button",{type:"button",textContent:"Clear form",className:"secondary",onclick:()=>fill(null)})),msg,list);
fill(null);
db.auth.onAuthStateChange(()=>setTimeout(async()=>{if(await isAdmin())manage();else load();},0));
})();
