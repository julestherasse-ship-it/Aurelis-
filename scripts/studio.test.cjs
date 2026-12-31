const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const read = p => fs.readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');
const html = read('studio/index.html');
const code = html.split('<script>')[1].split('</script>')[0];
const catalog = read('assets/offers-catalog.js');
function open(slug, hostname='test.vercel.app', replies=[], measurementConsent=false) {
  const elements={}, fields={}, requests=[], conversions=[];
  function element() {
    return {value:'',children:[],set textContent(v){this.children=[];this.text=v},get textContent(){return this.text},dataset:{},classList:{add(){},remove(){}},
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
  const ctx=vm.createContext({document:{getElementById:id=>e[id],createElement:element},window:{AurelisConsent:{hasMeasurementConsent:()=>measurementConsent},AurelisAnalytics:{formSuccess:data=>conversions.push(data)}},location,URLSearchParams,crypto:require('node:crypto').webcrypto,AbortSignal,
    fetch:async(url,settings)=>{requests.push([url,JSON.parse(settings.body)]);return {ok:true,json:async()=>replies.shift()}}});
  vm.runInContext(catalog,ctx);
  vm.runInContext(read("assets/studio-directions.js"),ctx);
  vm.runInContext(code,ctx);
  fields.consent.checked=true;
  return {e,fields,requests,location,conversions,submit:()=>e.quote.onsubmit({preventDefault(){}})};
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
for(const [tier,names] of Object.entries({signature:['Gravure','Soleil','Pétales'],prestige:['Sculpture','Galaxie','Aurore','Relief']})){
  for(const [index,name] of names.entries()){
    test(tier+' / '+name+' rejoint le devis',async()=>{
      const {e,fields,submit}=open(tier);
      assert.equal(e.variants.children.length,names.length);
      e.company.value='Maison Test';
      e.variants.children[index].onclick();
      assert.equal(e.variants.children[index]['aria-pressed'],'true');
      e.continue.onclick();
      assert.ok(e.selection.textContent.includes('Animation '+name));
      assert.equal(fields.company.value,'Maison Test');
      fields.consent.checked=true;
      await submit();
      assert.ok(e.draft.value.includes('Animation choisie : '+name));
    });
  }
}
test('choix distincts par formule, sans report sur Elite',async()=>{
  const {e,fields,submit}=open('signature');
  e.variants.children[2].onclick();
  e.tiers.children[2].onclick();
  e.variants.children[1].onclick();
  e.tiers.children[1].onclick();
  assert.equal(e.sample.dataset.effect,'petals');
  e.tiers.children[2].onclick();
  assert.equal(e.sample.dataset.effect,'galaxy');
  e.tiers.children[3].onclick();
  fields.consent.checked=true;
  await submit();
  assert.doesNotMatch(e.draft.value,/Animation choisie/);
});

for(const [activity,expected] of [
  ['Bistro de quartier','Gastronomie'],['Salon de thé','Gastronomie'],['Friterie','Gastronomie'],
  ['Salon de coiffure','Coiffure'],['Barbier','Coiffure'],['Art floral','Nature'],
  ['Maison immobilière','Architecture'],['Logiciel métier','Numérique'],['Salon de yoga','Abstrait']
]) test('Direction Studio '+activity,async()=>{
  const {e,fields,submit}=open('signature');
  e.activity.value=activity;
  e.details.value='Présentation du projet';
  e.editor.oninput();
  const automatic=e.motif.innerHTML;
  assert.ok(!automatic.includes('undefined'));
  e.artChoice.selectedIndex=1;
  e.artChoice.value=expected;
  e.editor.oninput();
  assert.equal(e.motif.innerHTML,automatic);
  e.artChoice.selectedIndex=0;
  e.continue.onclick();
  fields.consent.checked=true;
  await submit();
  assert.ok(e.draft.value.includes(' / '+expected));
});
test('Illustration demandée et refus des fleurs dans le brief corrigé',async()=>{
  const {e,fields,submit}=open('essential');
  e.activity.value='Restaurant';
  e.artChoice.selectedIndex=3;
  e.artChoice.value='Nature';
  e.continue.onclick();
  fields.consent.checked=true;
  await submit();
  assert.match(e.draft.value,/\/ Nature/);
  e.artChoice.selectedIndex=0;
  fields.activity.value='Fleuriste';
  fields.needs.value='Sans motifs floraux';
  await submit();
  assert.match(e.draft.value,/\/ Abstrait/);
  fields.activity.value='Barbier';
  await submit();
  assert.match(e.draft.value,/\/ Coiffure/);
});
test('Le métier adapte le bouton et le récapitulatif sans écraser un choix manuel',async()=>{
  const {e,fields,submit}=open('signature');
  e.activity.value='Photographe';
  e.details.value='Des portraits en studio';
  e.editor.oninput();
  assert.match(e.action.textContent,/Demander un devis/);
  assert.match(e.advice.textContent,/photos/);
  e.goal.value='Prendre rendez-vous';
  e.editor.oninput();
  e.continue.onclick();
  assert.match(e.review.textContent,/Photographie · Prendre rendez-vous/);
  fields.consent.checked=true;
  await submit();
  assert.match(e.draft.value,/Objectif : Prendre rendez-vous/);
});
test('La liste suggère 40 activités et conserve un motif défini pour chacune',()=>{
  const {e}=open('prestige');
  const list=html.split('<datalist id="metiers">')[1].split('</datalist>')[0];
  const items=Array.from(list.matchAll(/value="([^"]+)"/g),m=>m[1]);
  assert.equal(new Set(items).size,40);
  for(const name of items){
    e.activity.value=name;
    e.editor.oninput();
    assert.doesNotMatch(e.motif.innerHTML,/undefined/);
    assert.match(e.advice.textContent,/Question à proposer/);
  }
});
test('Garage automobile : vraie photo, disposition, navigation et brief adaptés',async()=>{
  const {e,fields,submit}=open('signature');
  e.activity.value='Garage automobile à Mons';
  e.company.value='Garage Test';
  e.details.value='Entretien et diagnostic';
  e.editor.oninput();
  assert.equal(e.sample.dataset.layout,'atelier');
  assert.equal(e.sample.dataset.style,'Graphite');
  assert.equal(e.sample.dataset.photo,'true');
  assert.match(e.motif.innerHTML,/garage\.webp/);
  assert.match(e.action.textContent,/Prendre rendez-vous/);
  assert.deepEqual(e.sectionPreview.children.map(c=>c.textContent),['Entretien & révision','Diagnostic','Prendre rendez-vous']);
  e.referenceInput.value='https://example.com/image — atelier lumineux';
  e.continue.onclick();
  assert.equal(fields.references.value,e.referenceInput.value);
  fields.consent.checked=true;
  await submit();
  assert.match(e.draft.value,/Direction visuelle : Graphite \/ Automobile/);
  assert.match(e.draft.value,/Composition : Atelier \/ services/);
  assert.match(e.draft.value,/Références : https:\/\/example.com\/image/);
});
test('Photo et structure suivent le métier et les choix manuels restent prioritaires',()=>{
  const {e}=open('prestige');
  for(const [activity,layout,theme,image] of [
    ['Restaurant gastronomique','immersive','Bordeaux','food'],
    ['Fleuriste','editorial','Botanique','flora'],
    ['Architecte','editorial','Ivoire','architecture'],
    ['Garage indépendant','atelier','Graphite','garage']
  ]){
    e.activity.value=activity;
    e.editor.oninput();
    assert.equal(e.sample.dataset.layout,layout);
    assert.equal(e.sample.dataset.style,theme);
    assert.match(e.motif.innerHTML,new RegExp(image+'\\.webp'));
    assert.equal(e.sectionPreview.children.length,3);
  }
  e.theme.value='Champagne';
  e.layout.value='minimal';
  e.artChoice.selectedIndex=1;
  e.artChoice.value='Abstrait';
  e.editor.oninput();
  assert.equal(e.sample.dataset.layout,'minimal');
  assert.equal(e.sample.dataset.style,'Champagne');
  assert.equal(e.sample.dataset.photo,'false');
  assert.doesNotMatch(e.motif.innerHTML,/garage\.webp/);
});
test('Les photos de démonstration sont présentes localement',()=>{
  for(const name of ['garage','food','flora','architecture']){
    const file=read('assets/studio/'+name+'.webp');
    assert.match(file.slice(0,4),/RIFF/);
  }
});

test('Le catalogue contient 20 secteurs distincts et 60 directions fonctionnelles',()=>{
  const {e}=open('signature');
  const ctx=vm.createContext({window:{}});
  vm.runInContext(read('assets/studio-directions.js'),ctx);
  const catalog=ctx.window.AurelisStudioDirections;
  assert.equal(catalog.sectors.length,20);
  assert.equal(new Set(catalog.sectors.map(x=>x.photo)).size,20);
  const refs=new Set();
  for(const sector of catalog.sectors){
    const choices=new Set();
    assert.match(read('assets/studio/'+sector.photo+'.webp').slice(0,4),/RIFF/);
    e.sectorOverride.value=sector.id;
    e.editor.oninput();
    assert.equal(e.sample.dataset.sector,sector.id);
    assert.equal(e.directionChoices.children.length,3);
    for(const [index,[name,layout,theme]] of sector.styles.entries()){
      refs.add(sector.id+'|'+name);choices.add(layout+'|'+theme);
      e.directionChoices.children[index].onclick();
      assert.equal(e.sample.dataset.layout,layout);
      assert.equal(e.sample.dataset.style,theme);
      assert.equal(e.sample.dataset.photo,'true');
      assert.match(e.motif.innerHTML,new RegExp(sector.photo+'\\.webp'));
      assert.equal(e.directionChoices.children[index]['aria-pressed'],'true');
    }
    assert.equal(choices.size,3);
  }
  assert.equal(refs.size,60);
});
for(const [activity,sector] of [
  ['Garage automobile à Mons','garage'],['Brasserie gastronomique','restaurant'],['Friterie artisanale','fastfood'],
  ['Pâtisserie artisanale','bakery'],['Hôtel de charme','hotel'],['Agence immobilière','property'],
  ['Fleuriste','florist'],['Salon de coiffure','barber'],['Institut de beauté','beauty'],['Joaillier créateur','jewelry'],
  ['Boutique de vêtements','retail'],['Salle de fitness','fitness'],['Dentiste','health'],['Cabinet comptable','professional'],
  ['Plombier chauffagiste','craft'],['Rénovation en bâtiment','construction'],['Entreprise de livraison','transport'],
  ['SaaS comptable','technology'],['Studio photographe','photography'],['Organisation événementielle','events']
]){
  test('Détection secteur '+activity,()=>{
    const {e}=open('prestige');
    e.activity.value=activity;
    e.editor.oninput();
    assert.equal(e.sample.dataset.sector,sector);
    assert.equal(e.directionChoices.children.length,3);
    assert.equal(e.sample.dataset.photo,'true');
  });
}
test('Onglets mobiles et sélection d’une direction conservée dans le brief',async()=>{
  const {e,fields,submit}=open('essential');
  assert.match(html,/position:sticky;top:0;z-index:10/);
  assert.equal(e.tabActivity['aria-pressed'],undefined);
  e.nextStyle.onclick();
  assert.equal(e.panelStyle.dataset.active,'true');
  assert.equal(e.panelActivity.dataset.active,'false');
  e.activity.value='Garage automobile à Mons';e.editor.oninput();
  e.directionChoices.children[1].onclick();
  e.nextMotion.onclick();
  assert.equal(e.panelMotion.dataset.active,'true');
  assert.equal(e.panelStyle.dataset.active,'false');
  assert.equal(e.expand.hidden,false);
  e.continue.onclick();
  fields.consent.checked=true;
  await submit();
  assert.match(e.draft.value,/Maquette de référence : Showroom premium/);
  assert.match(e.draft.value,/Secteur : Garage & automobile/);
  assert.match(e.draft.value,/Composition : Immersif/);
});

test('Studio: conversion only for an accepted, new lead with measurement consent',async()=>{
  for(const [allow,reply,expected] of [
    [true,{ok:true,accepted:true,id:'lead-new',opportunityId:'opp-1'},1],
    [false,{ok:true,accepted:true,id:'lead-new'},0],
    [true,{ok:true,accepted:true,id:'lead-new',duplicate:true},0],
    [true,{ok:true,accepted:false,id:'lead-new'},0],
    [true,{ok:true,accepted:true,id:'00000000-0000-4000-8000-000000000000'},0],
  ]){
    const {submit,conversions}=open('elite','aurelis.ink',[reply],allow);
    await submit();
    assert.equal(conversions.length,expected);
    if(expected){
      assert.equal(conversions[0].recorded,true);
      assert.equal(conversions[0].id,'lead-new');
      assert.equal(conversions[0].offer,'Aurelis Elite');
      assert.equal(conversions[0].qualified,true);
      assert.equal('email' in conversions[0],false);
    }
  }
  const preview=open('elite','test.vercel.app',[{ok:true,accepted:true,id:'lead-new'}],true);
  await preview.submit();
  assert.equal(preview.conversions.length,0);
});

test('Essential à 790 euros : le Studio et le brief correspondent au catalogue',async()=>{
  const {e,fields,requests,submit}=open('essential','aurelis.ink',[{ok:true,accepted:true,id:'lead-test'}]);
  e.company.value='Test local';e.activity.value='Garage automobile';e.details.value='Entretien et diagnostic';
  e.continue.onclick();assert.match(e.selection.textContent,/790 € HTVA/);fields.needs.value='Un projet de site professionnel';fields.email.value='test@example.invalid';fields.consent.checked=true;
  await submit();
  assert.equal(requests.length,1);
  assert.equal(requests[0][1].priceLabel,'790 € HTVA');
});
