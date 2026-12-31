const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { webcrypto: crypto } = require('node:crypto');

const source = readFileSync(join(__dirname, '../assets/lead-funnel.js'), 'utf8');
const accepted = {ok: true, accepted: true, id: 'lead-1'};

function harness(lang = 'fr') {
  const posts = [], events = [], storage = new Map(), handlers = {};
  let dom, reply;
  const document = {
    documentElement: {lang},
    getElementById(id) {
      return dom[id] ??= {classList: {add(){}, remove(){}}, style: {}};
    },
    addEventListener(name, fn) { handlers[name] = fn; },
  };
  vm.runInNewContext(source, {
    document, crypto, window: {crypto, AurelisAnalytics: {formSuccess(data) { events.push(data); }}},
    sessionStorage: {
      getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k),
    },
    fetch: async (url, opts) => {
      posts.push(JSON.parse(opts.body));
      return {ok: true, json: async () => reply};
    },
  });
  async function send(fields = {}, response = accepted, double = false) {
    dom = {};
    reply = response;
    const values = {
      contactName: 'Test', email: 'qa@example.org', projectType: 'Site vitrine', needs: 'Test local',
      offer: 'Aurelis Essential', consent: true, company: '', country: '', budget: '',
      desiredDate: '', priceLabel: '', language: '', companyWebsiteConfirm: '', ...fields,
    };
    const elements = Object.fromEntries(Object.entries(values).map(([k,value]) => [k,{value, checked: !!value, classList: {toggle(){}, add(){}}}]));
    const submit = () => handlers.submit({preventDefault(){}, target: {id:'leadForm', elements}});
    submit();
    if (double) submit();
    await new Promise(resolve => setImmediate(resolve));
    return dom.leadSuccess?.hidden === false;
  }
  return {posts, events, send};
}

for (const name of ['Essential', 'Signature', 'Prestige', 'Elite']) {
  test(name + ' sans budget déclaré', async () => {
    const h = harness();
    assert.equal(await h.send({offer: 'Aurelis ' + name}), true);
    assert.equal(h.posts[0].budget, 'À définir ensemble');
  });
}
test('budget anglais', async () => {
  const h = harness('en');
  await h.send();
  assert.equal(h.posts[0].budget, 'To define together');
});
test('budget explicite conservé', async () => {
  const h = harness();
  await h.send({budget:'Moins de 1 000 €'});
  assert.equal(h.posts[0].budget, 'Moins de 1 000 €');
});
test('nouvelle demande après succès', async () => {
  const h = harness();
  await h.send();
  await h.send({needs:'Deuxième projet'});
  assert.notEqual(h.posts[0].idempotencyKey, h.posts[1].idempotencyKey);
});
test('même clé après erreur', async () => {
  const h = harness();
  await h.send({}, {ok:false});
  await h.send();
  assert.ok(h.posts[0].idempotencyKey);
  assert.equal(h.posts[0].idempotencyKey, h.posts[1].idempotencyKey);
});
for (const reply of [{...accepted, accepted:false}, {...accepted, id:null}, {...accepted, id:'00000000-0000-0000-0000-000000000000'}]) {
  test('aucune conversion sans confirmation ' + JSON.stringify(reply), async () => {
    const h = harness();
    assert.equal(await h.send({},reply), false);
    assert.equal(h.events.length, 0);
  });
}
test('double envoi', async () => {
  const h = harness();
  await h.send({}, accepted, true);
  assert.equal(h.posts.length, 1);
  assert.equal(h.events.length, 1);
});
test('validation avant envoi', async () => {
  const h = harness();
  await h.send({consent:false});
  await h.send({email:'incorrect'});
  assert.equal(h.posts.length, 0);
});

test('Essential: anciens prix et prix manipulés ne remplacent pas le catalogue', async () => {
  for (const [locale,expected] of [['fr','790 € HTVA'],['en','€790 excl. VAT']]) {
    const h = harness(locale);
    assert.equal(await h.send({offer:'Aurelis Essential',priceLabel:'prix périmé'}), true);
    assert.equal(h.posts[0].priceLabel,expected);
  }
});
