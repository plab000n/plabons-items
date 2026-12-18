const SUPABASE_URL = "https://npryqfmmmunnepiebhsj.supabase.co";
const SUPABASE_KEY = "sb_publishable_cRA4UNhlVpsXCgKJfwzczQ_0m-O33HO";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const ADMIN_EMAIL = "pkplabon121@gmail.com";
const COUNTRIES = {US:"USA",UK:"UK",CA:"Canada",AU:"Australia",BD:"Bangladesh",DE:"Germany",IT:"Italy",FR:"France"};
let currentCollectionId = null;
let cachedCollections = [];
let currentProducts = [];
const $ = id => document.getElementById(id);
const status = message => { if ($("admin-status")) $("admin-status").textContent = message; };

function currentCountry(){ return $("country-filter").value || "US"; }
function closeDrawer(){ $("drawer").classList.add("hidden"); $("drawer-backdrop").classList.add("hidden"); }
$("menu-open").addEventListener("click",()=>{ $("drawer").classList.remove("hidden"); $("drawer-backdrop").classList.remove("hidden"); });
$("menu-close").addEventListener("click",closeDrawer);
$("drawer-backdrop").addEventListener("click",closeDrawer);
$("home-link").addEventListener("click",()=>{ closeDrawer(); window.scrollTo({top:0,behavior:"smooth"}); });
$("help-link").addEventListener("click",()=>{ $("drawer-help").classList.toggle("hidden"); });
$("admin-link").addEventListener("click",()=>{ closeDrawer(); $("admin-panel").classList.remove("hidden"); $("admin-panel").scrollIntoView({behavior:"smooth",block:"start"}); });
$("country-filter").addEventListener("change",async()=>{ $("country-label").textContent=COUNTRIES[currentCountry()]||"USA"; if(cachedCollections.length) await showCollection(cachedCollections.find(c=>String(c.id)===String(currentCollectionId))||cachedCollections[0]); if(await isAdmin()) await loadAdminProducts(); });

async function isAdmin(){ const {data:{user}}=await supabaseClient.auth.getUser(); return user?.email?.toLowerCase()===ADMIN_EMAIL; }
async function checkSession(){
  const {data:{session}}=await supabaseClient.auth.getSession();
  const admin= session?.user?.email?.toLowerCase()===ADMIN_EMAIL;
  $("login-area").classList.toggle("hidden",admin);
  $("admin-tools").classList.toggle("hidden",!admin);
  $("logout-button").classList.toggle("hidden",!admin);
  if(admin){ await loadCollections(); await loadCollectionManager(); await loadAdminProducts(); await loadSupportSettings(true); }
  else { if($("admin-products")) $("admin-products").innerHTML=""; }
}
$("login-button").addEventListener("click",async()=>{
  const email=$("admin-email").value.trim().toLowerCase(), password=$("admin-password").value;
  if(email!==ADMIN_EMAIL){status("This email is not the admin account.");return;}
  const {error}=await supabaseClient.auth.signInWithPassword({email,password});
  if(error){status("Login failed: "+error.message);return;}
  $("admin-password").value="";status("Admin login successful.");await checkSession();
});
$("logout-button").addEventListener("click",async()=>{await supabaseClient.auth.signOut();status("Logged out.");await checkSession();});

async function loadCollections(){
  const {data,error}=await supabaseClient.from("collections").select("id,title,announcement,collection_date").eq("is_published",true).order("created_at",{ascending:false});
  if(error){console.error(error);$("products").textContent="Could not load collections.";return;}
  cachedCollections=data||[];
  const list=$("collection-list"), selector=$("upload-collection"), previous=selector.value;
  list.innerHTML="";selector.innerHTML="";
  if(!cachedCollections.length){$("collection-title").textContent="No collections yet";$("collection-announcement").textContent="";$("products").textContent="No products available yet.";$("admin-products").innerHTML="";return;}
  cachedCollections.forEach(c=>{
    const b=document.createElement("button");b.textContent=c.title;b.className=String(c.id)===String(currentCollectionId)?"active":"";b.addEventListener("click",()=>showCollection(c));list.appendChild(b);
    const o=document.createElement("option");o.value=c.id;o.textContent=c.title;selector.appendChild(o);
  });
  if(cachedCollections.some(c=>String(c.id)===previous)) selector.value=previous;
  const chosen=cachedCollections.find(c=>String(c.id)===String(currentCollectionId))||cachedCollections[0];
  await showCollection(chosen);
}

function productImageUrl(path){return supabaseClient.storage.from("product-images").getPublicUrl(path).data.publicUrl;}
function selectedProductIds(){return Array.from($("admin-products").querySelectorAll(".product-select:checked")).map(x=>x.value);}
function syncSelectAll(){const all=Array.from($("admin-products").querySelectorAll(".product-select"));$("select-all-products").checked=all.length>0&&all.every(x=>x.checked);}

async function showCollection(collection){
  if(!collection)return;
  currentCollectionId=collection.id;$("collection-title").textContent=collection.title;$("collection-announcement").textContent=collection.announcement||"";
  document.querySelectorAll("#collection-list button").forEach(b=>b.classList.toggle("active",b.textContent===collection.title));
  const {data,error}=await supabaseClient.from("products").select("id,image_path,product_name,description,country_code,availability_status").eq("collection_id",collection.id).eq("country_code",currentCountry()).order("created_at",{ascending:false});
  if(error){console.error(error);$("products").textContent="Could not load products. If the database update has not been run, run supabase_update.sql first.";return;}
  currentProducts=data||[];
  const container=$("products"), adminBox=$("admin-products");container.innerHTML="";adminBox.innerHTML="";$("select-all-products").checked=false;
  if(!currentProducts.length){container.innerHTML="<p>No products for this country in this collection yet.</p>";adminBox.innerHTML="<p class='muted'>No photos to manage for this country and collection.</p>";return;}
  currentProducts.forEach(product=>{
    const unavailable=product.availability_status==="unavailable";
    const card=document.createElement("article");card.className="product"+(unavailable?" unavailable":"");
    const img=document.createElement("img");img.src=productImageUrl(product.image_path);img.alt=product.product_name||"Product photo";img.loading="lazy";card.appendChild(img);
    if(product.product_name){const name=document.createElement("h3");name.textContent=product.product_name;card.appendChild(name);}
    if(product.description){const desc=document.createElement("p");desc.textContent=product.description;card.appendChild(desc);}
    if(unavailable){const tag=document.createElement("span");tag.className="status-tag";tag.textContent="STOPPED / UNAVAILABLE";card.appendChild(tag);}
    const interested=document.createElement("button");interested.className="interested";interested.textContent=unavailable?"Currently Unavailable":"Take Screenshot";interested.disabled=unavailable;
    interested.addEventListener("click",async()=>{
      if(unavailable)return;
      interested.disabled=true;
      interested.textContent="Preparing image...";
      try{
        const imageUrl=productImageUrl(product.image_path);
        const response=await fetch(imageUrl);
        if(!response.ok)throw new Error("Could not download this product photo.");
        const blob=await response.blob();
        const objectUrl=URL.createObjectURL(blob);
        const link=document.createElement("a");
        const safeName=(product.product_name||"plabons-item").replace(/[^a-z0-9_-]/gi,"-").replace(/-+/g,"-");
        link.href=objectUrl;
        link.download=`${safeName}-${product.id}.jpg`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(objectUrl),1500);
        interested.textContent="Downloaded";
      }catch(error){
        console.error("Product photo download failed:",error);
        alert("Could not download the photo. Please try again.");
        interested.textContent="Take Screenshot";
      }finally{
        interested.disabled=false;
      }
    });card.appendChild(interested);window.addBuyerButtons?.(card,product);container.appendChild(card);
  });
}


async function loadAdminProducts(){
  if(!(await isAdmin())) return;
  const box=$("admin-products"); box.innerHTML="Loading all photos...";
  const {data,error}=await supabaseClient.from("products").select("id,image_path,product_name,description,country_code,availability_status,collection_id").order("created_at",{ascending:false});
  if(error){box.textContent="Could not load photo manager: "+error.message;return;}
  box.innerHTML=""; $("select-all-products").checked=false;
  if(!data?.length){box.innerHTML="<p class='muted'>No photos uploaded yet.</p>";return;}
  data.forEach(product=>{
    const unavailable=product.availability_status==="unavailable";
    const card=document.createElement("article");card.className="product"+(unavailable?" unavailable":"");
    const img=document.createElement("img");img.src=productImageUrl(product.image_path);img.alt=product.product_name||"Product photo";img.loading="lazy";card.appendChild(img);
    const title=document.createElement("h3");title.textContent=product.product_name||`Product #${product.id}`;card.appendChild(title);
    const meta=document.createElement("p");meta.textContent=`${COUNTRIES[product.country_code]||product.country_code||"USA"} · Collection #${product.collection_id}`;card.appendChild(meta);
    if(product.description){const d=document.createElement("p");d.textContent=product.description;card.appendChild(d);}
    const tools=document.createElement("div");tools.className="admin-product-tools";
    const choose=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.className="product-select";check.value=String(product.id);check.dataset.path=product.image_path;check.addEventListener("change",syncSelectAll);const label=document.createElement("span");label.textContent="Select this photo";choose.append(check,label);tools.appendChild(choose);
    const select=document.createElement("select");select.innerHTML='<option value="available">Available</option><option value="unavailable">Stopped / Unavailable</option>';select.value=unavailable?"unavailable":"available";
    select.addEventListener("change",async()=>{select.disabled=true;const {error}=await supabaseClient.from("products").update({availability_status:select.value}).eq("id",product.id);select.disabled=false;if(error){alert("Status update failed: "+error.message);select.value=unavailable?"unavailable":"available";return;}status("Product availability updated.");if(String(product.collection_id)===String(currentCollectionId)&&product.country_code===currentCountry()){const c=cachedCollections.find(x=>String(x.id)===String(currentCollectionId));if(c)await showCollection(c);}await loadAdminProducts();});
    tools.appendChild(select);card.appendChild(tools);box.appendChild(card);
  });
}

async function loadCollectionManager(){
  if(!(await isAdmin())) return;
  const box=$("admin-collections");
  const {data,error}=await supabaseClient.from("collections").select("id,title,is_published").order("created_at",{ascending:false});
  if(error){box.textContent="Could not load collections: "+error.message;return;}
  box.replaceChildren();
  if(!data?.length){box.textContent="No collections yet.";return;}
  data.forEach(c=>{
    const row=document.createElement("div");row.className="collection-admin-row";
    const label=document.createElement("span");label.textContent=c.title+(c.is_published?"":" (unpublished)");
    const del=document.createElement("button");del.className="danger";del.textContent="Delete";
    del.addEventListener("click",async()=>{
      if(!(await isAdmin())){status("Please log in as admin first.");return;}
      if(!confirm(`Delete collection "${c.title}" and ALL its product photos? This cannot be undone.`))return;
      del.disabled=true;
      const {data:products,error:readErr}=await supabaseClient.from("products").select("id,image_path").eq("collection_id",c.id);
      if(readErr){status("Could not read collection products: "+readErr.message);del.disabled=false;return;}
      const paths=(products||[]).map(p=>p.image_path).filter(Boolean);
      if(paths.length){const {error:storageErr}=await supabaseClient.storage.from("product-images").remove(paths);if(storageErr){status("Could not delete product images: "+storageErr.message);del.disabled=false;return;}}
      const {error:productsErr}=await supabaseClient.from("products").delete().eq("collection_id",c.id);
      if(productsErr){status("Could not delete collection products: "+productsErr.message);del.disabled=false;return;}
      const {error:collectionErr}=await supabaseClient.from("collections").delete().eq("id",c.id);
      if(collectionErr){status("Could not delete collection: "+collectionErr.message);del.disabled=false;return;}
      if(String(currentCollectionId)===String(c.id))currentCollectionId=null;
      status(`Collection "${c.title}" deleted.`);await loadCollections();await loadCollectionManager();await loadAdminProducts();
    });
    row.append(label,del);box.appendChild(row);
  });
}

$("create-button").addEventListener("click",async()=>{
  if(!(await isAdmin())){status("Please log in as admin first.");return;}
  const title=$("new-title").value.trim(),announcement=$("new-announcement").value.trim();if(!title){status("Enter a collection title.");return;}
  const {error}=await supabaseClient.from("collections").insert({title,announcement,collection_date:new Date().toISOString().slice(0,10),is_published:true});
  if(error){status("Create failed: "+error.message);return;}$("new-title").value="";$("new-announcement").value="";status("Collection created and published.");await loadCollections();await loadCollectionManager();
});

$("upload-button").addEventListener("click",async()=>{
  const button=$("upload-button");
  status("Upload button clicked. Checking login and selected files...");
  button.disabled=true;
  try {
    if(!(await isAdmin())){status("Please log in as admin first.");return;}
    const collectionId=Number($("upload-collection").value);
    const files=Array.from($("image-files").files||[]);
    if(!collectionId){status("Select a collection first. If the list is empty, create a collection first.");return;}
    if(!files.length){status("Choose at least one photo before clicking Upload Photos.");return;}
    const productName=$("product-name").value.trim();
    const description=$("product-description").value.trim();
    const countryCode=$("upload-country").value;
    const availabilityStatus=$("upload-status").value;
    let uploaded=0,failed=0;
    for(const file of files){
      status(`Uploading ${uploaded+failed+1} of ${files.length}: ${file.name}`);
      if(!file.type.startsWith("image/")){failed++;continue;}
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const unique=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():`${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const path=`${countryCode}/${collectionId}/${Date.now()}-${unique}-${safeName}`;
      const {error:uploadError}=await supabaseClient.storage.from("product-images").upload(path,file,{upsert:false});
      if(uploadError){console.error("Storage upload failed:",uploadError);failed++;status("Storage upload failed: "+uploadError.message);continue;}
      const {error:insertError}=await supabaseClient.from("products").insert({image_path:path,collection_id:collectionId,collection_date:new Date().toISOString().slice(0,10),product_name:productName||null,description:description||null,country_code:countryCode,availability_status:availabilityStatus});
      if(insertError){console.error("Product database insert failed:",insertError);await supabaseClient.storage.from("product-images").remove([path]);failed++;status("Image uploaded but database save failed: "+insertError.message);continue;}
      uploaded++;
    }
    $("image-files").value="";
    status(`Upload finished: ${uploaded} uploaded, ${failed} failed.`);
    if(countryCode===currentCountry()) await loadCollections();
    await loadAdminProducts();
  } catch(err) {
    console.error("Unexpected upload error:",err);
    status("Upload error: "+(err?.message||String(err)));
  } finally { button.disabled=false; }
});

$("select-all-products").addEventListener("change",()=>{$("admin-products").querySelectorAll(".product-select").forEach(c=>c.checked=$("select-all-products").checked);});
$("delete-selected-button").addEventListener("click",async()=>{
  if(!(await isAdmin())){status("Please log in as admin first.");return;}
  const ids=selectedProductIds();if(!ids.length){status("Select photos visually first, or use Select All Photos (All Countries & Collections).");return;}
  if(!confirm(`Permanently delete ${ids.length} selected photo(s)? This cannot be undone.`))return;
  const button=$("delete-selected-button");button.disabled=true;let deleted=0,failed=0;
  try{for(const id of ids){const cb=$("admin-products").querySelector(`.product-select[value="${CSS.escape(id)}"]`);if(!cb)continue;const path=cb.dataset.path;
    const {error:rowError}=await supabaseClient.from("products").delete().eq("id",Number(id));if(rowError){console.error(rowError);failed++;continue;}
    const {error:storageError}=await supabaseClient.storage.from("product-images").remove([path]);if(storageError){console.error(storageError);failed++;continue;}deleted++;
  }}finally{button.disabled=false;}
  status(`Deleted ${deleted} photo(s).${failed?` ${failed} could not be fully removed; check Storage/database.`:""}`);await loadCollections();await loadAdminProducts();
});

async function loadSupportSettings(fillAdmin=false){
  const {data,error}=await supabaseClient.from("site_settings").select("id,support_name,support_whatsapp,support_email,support_message,facebook_url,instagram_url,site_rules,logo_path").eq("id",1).maybeSingle();
  if(error){console.warn("Support settings not loaded. Run the SQL update if needed.",error.message);return;}
  const s=data||{};
  $("support-name").textContent=s.support_name||"";
  $("support-whatsapp").replaceChildren();if(s.support_whatsapp){const a=document.createElement("a");a.href="https://wa.me/"+s.support_whatsapp.replace(/\D/g,"");a.target="_blank";a.rel="noopener";a.textContent="WhatsApp: "+s.support_whatsapp;$("support-whatsapp").appendChild(a);}
  $("support-email").replaceChildren();if(s.support_email){const a=document.createElement("a");a.href="mailto:"+s.support_email;a.textContent="Email: "+s.support_email;$("support-email").appendChild(a);}
  $("support-message").textContent=s.support_message||"";
  $("support-facebook").replaceChildren();if(s.facebook_url){const a=document.createElement("a");a.href=s.facebook_url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Facebook";$("support-facebook").appendChild(a);}
  $("support-instagram").replaceChildren();if(s.instagram_url){const a=document.createElement("a");a.href=s.instagram_url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Instagram";$("support-instagram").appendChild(a);}
  const rules=(s.site_rules||"").trim();$("site-rules").textContent=rules;$("site-rules-panel").classList.toggle("hidden",!rules);
  const logo=$("site-logo");if(s.logo_path){logo.src=productImageUrl(s.logo_path);logo.classList.add("visible");}else{logo.removeAttribute("src");logo.classList.remove("visible");}
  if(fillAdmin){$("support-name-input").value=s.support_name||"";$("support-whatsapp-input").value=s.support_whatsapp||"";$("support-email-input").value=s.support_email||"";$("support-message-input").value=s.support_message||"";$("facebook-url-input").value=s.facebook_url||"";$("instagram-url-input").value=s.instagram_url||"";$("site-rules-input").value=s.site_rules||"";}
}
$("site-logo-file").addEventListener("change",()=>{
  const file=$("site-logo-file").files[0],preview=$("site-logo-preview");
  if(!file){preview.removeAttribute("src");preview.classList.remove("visible");return;}
  if(!file.type.startsWith("image/")){status("Please choose an image file for the logo.");$("site-logo-file").value="";return;}
  preview.src=URL.createObjectURL(file);preview.classList.add("visible");
});
$("save-logo-button").addEventListener("click",async()=>{
  if(!(await isAdmin())){status("Please log in as admin first.");return;}
  const file=$("site-logo-file").files[0];if(!file){status("আগে একটি logo image বেছে নাও।");return;}
  if(!file.type.startsWith("image/")){status("Please choose an image file for the logo.");return;}
  const button=$("save-logo-button");button.disabled=true;
  try{
    const path=`site-assets/logo-${Date.now()}-${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
    const {error:uploadError}=await supabaseClient.storage.from("product-images").upload(path,file,{upsert:false});
    if(uploadError){status("Logo upload failed: "+uploadError.message);return;}
    const {error:saveError}=await supabaseClient.from("site_settings").upsert({id:1,logo_path:path},{onConflict:"id"});
    if(saveError){status("Logo uploaded but could not save settings: "+saveError.message);return;}
    $("site-logo-file").value="";$("site-logo-preview").classList.remove("visible");status("Logo saved successfully.");await loadSupportSettings(false);await loadSupportSettings(true);
  }finally{button.disabled=false;}
});
$("remove-logo-button").addEventListener("click",async()=>{
  if(!(await isAdmin())){status("Please log in as admin first.");return;}
  if(!confirm("Remove the website logo?"))return;
  const {error}=await supabaseClient.from("site_settings").upsert({id:1,logo_path:null},{onConflict:"id"});
  if(error){status("Could not remove logo: "+error.message);return;}
  $("site-logo-file").value="";$("site-logo-preview").removeAttribute("src");$("site-logo-preview").classList.remove("visible");status("Logo removed.");await loadSupportSettings(false);await loadSupportSettings(true);
});

$("save-support-button").addEventListener("click",async()=>{
  if(!(await isAdmin())){status("Please log in as admin first.");return;}
  const row={id:1,support_name:$("support-name-input").value.trim(),support_whatsapp:$("support-whatsapp-input").value.trim(),support_email:$("support-email-input").value.trim(),support_message:$("support-message-input").value.trim(),facebook_url:$("facebook-url-input").value.trim(),instagram_url:$("instagram-url-input").value.trim(),site_rules:$("site-rules-input").value.trim()};
  const {error}=await supabaseClient.from("site_settings").upsert(row,{onConflict:"id"});if(error){status("Could not save website settings: "+error.message);return;}status("Website settings saved.");await loadSupportSettings(false);await loadSupportSettings(true);
});

$("requests-button").addEventListener("click",async()=>{
  if(!(await isAdmin())){status("Please log in as admin first.");return;}
  const target=$("requests");target.textContent="Loading requests...";
  const {data,error}=await supabaseClient.from("interests").select("id,buyer_id,product_id,created_at").order("created_at",{ascending:false});if(error){target.textContent="Could not load requests: "+error.message;return;}
  target.innerHTML="";if(!data?.length){target.textContent="No interested requests yet.";return;}
  for(const r of data){const [b,p]=await Promise.all([supabaseClient.from("buyers").select("username,whatsapp,email").eq("id",r.buyer_id).maybeSingle(),supabaseClient.from("products").select("image_path,product_name,country_code").eq("id",r.product_id).maybeSingle()]);const item=document.createElement("div");item.className="panel";item.textContent=b.data?`${b.data.username} | WhatsApp: ${b.data.whatsapp} | Email: ${b.data.email} | Product: ${p.data?.product_name||p.data?.image_path||r.product_id} | Country: ${COUNTRIES[p.data?.country_code]||p.data?.country_code||"—"}`:`Request #${r.id}`;target.appendChild(item);}
});

supabaseClient.auth.onAuthStateChange(()=>{setTimeout(()=>checkSession(),0);});
$("country-label").textContent=COUNTRIES[currentCountry()];
loadCollections();checkSession();loadSupportSettings(false);

window.addEventListener("error",event=>{if(event?.message)status("JavaScript error: "+event.message);});
