const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const read = p => fs.readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');
const html = read('studio/index.html');
const code = html.split('<script>')[1].split('</script>')[0];
const catalog = read('assets/offers-catalog.js');
function open(slug, hostname='test.vercel.app', replies=[]) {
  const elements={}, fields={}, requests=[];
  function element() {
    return {value:'',children:[],dataset:{},classList:{add(){},remove(){}},
      appendChild(c){this.children.push(c)},setAttribute(k,v){this[k]=v},focus(){},
      addEventListener(k,v){this['on'+k]=v},style:{removeProperty(){}}};
  }
  for(const [,id] of html.matchAll(/ id="([^"]+)"/g))elements[id]=element();
  for(const [,key] of html.matchAll(/ name="([^"]+)"/g)) fields[key]=element();
  const e=elements;
  Object.assign(e.quote,{elements:Object.assign(Object.values(fields),{namedItem:k=>fields[k]}),reportValidity:()=>true,reset(){}});
  fields.needs.value='Un projet de site';
  fields.email.value='test@example.org';
  fields.consent.checked=true;
  const location={hostname,protocol:'https:',search:'?formule='+slug};
  const ctx=vm.createContext({document:{getElementById:id=>e[id],createElement:element},window:{},location,URLSearchParams,crypto:require('node:crypto').webcrypto,AbortSignal,
    fetch:async(url,settings)=>{requests.push([url,JSON.parse(settings.body)]);return {ok:true,json:async()=>replies.shift()}}});
  vm.runInContext(catalog,ctx);
  vm.runInContext(code,ctx);
  fields.consent.checked=true;
  return {e,fields,requests,location,submit:()=>e.quote.onsubmit({preventDefault(){}})};
}
for (const slug of ['essential','signature','prestige']) {
  test('maquette et brief '+slug,()=>{
    const {e,fields}=open(slug);
    assert.ok(read('offres/index.html').includes('/studio/?formule='+slug));
    assert.equal(e.sample.dataset.tier,slug);
    assert.equal(e.editor.hidden,false);
    e.activity.value='Architecte';
    e.editor.oninput();
    const art=e.motif.innerHTML;
    e.activity.value='Fleuriste';
    e.editor.oninput();
    assert.notEqual(art,e.motif.innerHTML);
    e.continue.onclick();
    assert.equal(fields.activity.value,'Fleuriste');
    assert.equal(e.quote.hidden,false);
  });
}
test('Elite sans prix ni maquette, retour à Essential',()=>{
  const {e}=open('elite');
  assert.equal(e.editor.hidden,true);
  assert.equal(e.quote.hidden,false);
  assert.match(e.selection.textContent,/Sur devis/);
  assert.doesNotMatch(e.selection.textContent,/490/);
  e.tiers.children[0].onclick();
  assert.equal(e.editor.hidden,false);
  assert.equal(e.quote.hidden,true);
});
test('brouillon sans envoi et sans maquette pour Elite',async()=>{
  const {location,submit,requests,e}=open('elite');
  await submit();
  assert.match(location.href,/^mailto:/);
  assert.match(e.draft.value,/test@example.org/);
  assert.doesNotMatch(e.draft.value,/Direction visuelle/);
  assert.equal(requests.length,0);
});
test('e-mail et autorisation requis',async()=>{
  const {fields,submit,location}=open('elite');
  fields.email.value='';
  await submit();
  assert.equal(location.href,undefined);
  fields.email.value='test@example.org';
  fields.consent.checked=false;
  await submit();
  assert.equal(location.href,undefined);
});
test('refus, nouvelle tentative, double clic et confirmation',async()=>{
  const {submit,requests,e}=open('elite','aurelis.ink',[{ok:true,accepted:false,id:'test'},{ok:true,accepted:true,id:'test'}]);
  await submit();
  assert.match(e.status.textContent,/non confirmé/);
  await Promise.all([submit(),submit()]);
  assert.equal(requests.length,2);
  assert.equal(requests[0][0],'/api/leads');
  assert.equal(requests[0][1].idempotencyKey,requests[1][1].idempotencyKey);
  assert.match(e.status.textContent,/enregistrée/);
});
test('formule inconnue et préférences de mouvement',()=>{
  assert.equal(open('autre').e.sample.dataset.tier,'essential');
  assert.match(html,/prefers-reduced-motion:no-preference/);
});
