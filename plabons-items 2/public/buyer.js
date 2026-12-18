(()=>{
const db=supabaseClient, BUCKET="order-screenshots";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text,fn,cls)=>{const b=el("button",text,cls);b.type="button";b.onclick=fn;return b;};
const field=(box,label,type)=>{const l=el("label",label,"field"),i=el("input");i.type=type;l.append(i);box.append(l);return i;};
const user=async()=>(await db.auth.getSession()).data.session?.user;
const here=location.origin+location.pathname;
function modal(title){
  document.getElementById("modal")?.remove();
  const back=el("div",null,"modal");back.id="modal";
  const box=el("div",null,"panel modal-box");box.setAttribute("role","dialog");box.setAttribute("aria-label",title);
  const msg=el("p",null,"muted");msg.setAttribute("role","status");
  box.append(btn("Close",()=>back.remove(),"secondary"),el("h2",title),msg);
  back.append(box);document.body.append(back);
  return {box,back,say:t=>msg.textContent=t};
}
function account(){
  const {box,say}=modal("Buyer account");
  const name=field(box,"Full name (new accounts)","text"),email=field(box,"Email","email"),pass=field(box,"Password (6+ characters)","password");
  const run=async(fn,ok)=>{say("Please wait...");const {data,error}=await fn();say(error?error.message:ok(data));return !error;};
  const creds=()=>({email:email.value.trim(),password:pass.value});
  const row=el("div",null,"button-row");
  row.append(
    btn("Log in",async()=>{if(await run(()=>db.auth.signInWithPassword(creds()),()=>""))document.getElementById("modal")?.remove();}),
    btn("Sign up",()=>run(()=>db.auth.signUp({...creds(),options:{data:{full_name:name.value.trim()},emailRedirectTo:here}}),
      d=>d.user?.identities?.length===0?"This email already has an account. Log in or reset the password.":d.session?"Account created.":"Check your email to verify your account.")),
    btn("Continue with Google",()=>run(()=>db.auth.signInWithOAuth({provider:"google",options:{redirectTo:here}}),()=>"Opening Google...")),
    btn("Forgot password",()=>run(()=>db.auth.resetPasswordForEmail(email.value.trim(),{redirectTo:here}),()=>"If that account exists, a reset link has been sent."),"secondary"));
  box.append(row);
}
function newPassword(){
  const {box,say}=modal("Set a new password"),pass=field(box,"New password","password");
  box.append(btn("Save password",async()=>{const {error}=await db.auth.updateUser({password:pass.value});say(error?error.message:"Password updated.");}));
}
async function orderForm(product){
  if(!(await user()))return account();
  const {box,say}=modal("Upload order info for gifts");
  box.append(el("p",product.product_name||"Product #"+product.id));
  const pick=field(box,"Upload order screenshots (up to 5, 5 MB each)","file");pick.multiple=true;pick.accept="image/jpeg,image/png,image/webp";
  const previews=el("div",null,"thumbs");box.append(previews);
  const number=field(box,"Order number","text"),paypal=field(box,"PayPal mail","email");
  let files=[];
  const draw=()=>{previews.replaceChildren(...files.map((f,i)=>{const d=el("div"),img=el("img");img.src=URL.createObjectURL(f);img.onload=()=>URL.revokeObjectURL(img.src);img.alt=f.name;d.append(img,btn("Remove",()=>{files.splice(i,1);draw();},"secondary"));return d;}));};
  pick.onchange=()=>{const ok=[...pick.files].filter(f=>/^image\/(jpeg|png|webp)$/.test(f.type)&&f.size<=5242880);say(ok.length<pick.files.length?"Some files were skipped (JPG, PNG or WEBP up to 5 MB).":"");files=files.concat(ok).slice(0,5);pick.value="";draw();};
  const send=btn("Submit order",async()=>{
    if(!files.length||!number.value.trim()||!paypal.value.trim()||!paypal.checkValidity())return say("Add a screenshot, the order number and a valid PayPal email.");
    const me=await user();if(!me)return account();
    send.disabled=true;say("Uploading...");const paths=[];
    try{
      for(const f of files){const path=`${me.id}/${crypto.randomUUID()}.${f.type.split("/")[1]}`;const {error}=await db.storage.from(BUCKET).upload(path,f);if(error)throw error;paths.push(path);}
      const {error}=await db.from("orders").insert({product_id:product.id,order_number:number.value,paypal_email:paypal.value.trim(),screenshots:paths});
      if(error)throw error;
      say("Order submitted. Status: Pending. See it in My Orders.");send.textContent="Submitted";
    }catch(e){
      if(paths.length)await db.storage.from(BUCKET).remove(paths);
      say(e.code==="23505"?"You already submitted this order number for this product.":"Could not submit: "+e.message);send.disabled=false;
    }
  });
  box.append(send);
}
async function orders(admin){
  const me=await user();if(!me)return account();
  const {box,say}=modal(admin?"Buyer Order Management":"My Orders");say("Loading...");
  let q=db.from("orders").select("*").order("created_at",{ascending:false});
  if(!admin)q=q.eq("buyer_id",me.id);
  const {data,error}=await q;
  if(error)return say("Could not load orders: "+error.message);
  say(data.length?"":"No orders yet.");
  for(const o of data){
    const card=el("div",null,"panel"),thumbs=el("div",null,"thumbs");
    if(o.product_image){const i=el("img");i.src=productImageUrl(o.product_image);i.alt="Product";thumbs.append(i);}
    card.append(el("h3",`#${o.id} ${o.product_name||"Product #"+o.product_id}`),thumbs,
      el("p",`Order number: ${o.order_number}`),el("p",`PayPal: ${o.paypal_email}`),el("p",`Submitted: ${new Date(o.created_at).toLocaleString()}`),
      el("p",`Status: ${o.status==="Confirmed"||o.status==="Completed"?"✓ ":""}${o.status}`),el("p",`Refund: ${o.refund_status}`));
    if(o.rejection_reason)card.append(el("p","Reason: "+o.rejection_reason));
    const shots=el("div",null,"thumbs");card.append(shots);
    db.storage.from(BUCKET).createSignedUrls(o.screenshots,3600).then(({data:urls})=>(urls||[]).forEach((u,n)=>{
      if(!u.signedUrl)return;const a=el("a"),i=el("img");a.href=u.signedUrl;a.target="_blank";a.rel="noopener";i.src=u.signedUrl;i.alt="Screenshot "+(n+1);a.append(i);
      const d=el("a","Download");d.href=u.signedUrl+"&download=";shots.append(a,d);}));
    if(admin){
      card.append(el("p",`Buyer: ${o.buyer_name} (${o.buyer_email})`));
      const sel=el("select");["Pending","Confirmed","Completed","Rejected"].forEach(s=>sel.add(new Option(s,s)));sel.value=o.status;
      const why=el("input");why.placeholder="Rejection reason";why.value=o.rejection_reason||"";
      card.append(sel,why,btn("Save status",async()=>{const {error}=await db.from("orders").update({status:sel.value,rejection_reason:sel.value==="Rejected"?why.value.trim()||null:null}).eq("id",o.id);if(error)say(error.message);else orders(true);}));
    }
    box.append(card);
  }
}
window.addBuyerButtons=(card,product)=>card.append(btn("Upload Order Info for Gifts",()=>orderForm(product)));

// Products may have rendered before this file loaded
if(currentProducts.length)showCollection(cachedCollections.find(c=>String(c.id)===String(currentCollectionId)));

const nav=document.querySelector("#drawer nav");
const acct=btn("Log in / Sign up",async()=>{closeDrawer();if(await user()){await db.auth.signOut();}else account();});
nav.prepend(btn("My Orders",()=>{closeDrawer();orders(false);}),acct);
const manage=btn("Buyer Order Management",()=>orders(true));
document.getElementById("admin-tools").prepend(manage);
db.auth.onAuthStateChange((event,session)=>{
  acct.textContent=session?"Log out":"Log in / Sign up";
  if(event==="PASSWORD_RECOVERY")newPassword();
  if(event==="SIGNED_OUT")document.getElementById("modal")?.remove();
});
const oauth=new URLSearchParams(location.hash.slice(1)||location.search).get("error_description");
if(oauth)modal("Login did not finish").say(oauth);
})();
