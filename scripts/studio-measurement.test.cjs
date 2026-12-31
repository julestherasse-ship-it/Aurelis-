const { test }=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../assets/studio-measurement.js'),'utf8');
function boot(host, protocol, config, consent){
  const resources=[];
  let enabled=0;
  const window={AURELIS_CONFIG:config,AurelisConsent:{hasMeasurementConsent:()=>consent},AurelisAnalytics:{enable:()=>enabled++}};
  vm.runInNewContext(source,{window,location:{hostname:host,protocol},
    document:{createElement:()=>({}),head:{appendChild(el){resources.push(el.src||el.href);if(el.onload)el.onload()}}}});
  return {resources,enabled};
}
test('without measurement IDs or outside production, Studio loads no measurement resources',()=>{
  assert.deepEqual(boot('aurelis.ink','https:',{},true).resources,[]);
  assert.deepEqual(boot('preview.vercel.app','https:',{googleAdsId:'AW-test'},true).resources,[]);
  assert.deepEqual(boot('aurelis.ink','http:',{googleAdsId:'AW-test'},true).resources,[]);
});
test('production loads consent first and enables measurement only when granted',()=>{
  for(const consent of [false,true]){
    const result=boot('aurelis.ink','https:',{ga4MeasurementId:'G-test'},consent);
    assert.deepEqual(result.resources,['/assets/site-ui.css','/assets/consent.js','/assets/analytics.js']);
    assert.equal(result.enabled,consent?1:0);
  }
});
