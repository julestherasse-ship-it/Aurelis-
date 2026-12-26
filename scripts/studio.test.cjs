const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const read = p => fs.readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');
const studio = read('studio/index.html').split('<script>')[1].split('</script>')[0];
const catalog = read('assets/offers-catalog.js');
const page = read('offres/index.html');

function open(slug, hostname = 'aurelis.ink') {
  const elements = {}, data = new Map(), events = {};
  const location = {hostname, search: '?formule=' + slug, assign(url) { this.url = url; }};
  const document = {
    addEventListener(name, callback) { events[name] = callback; },
    getElementById(id) {
      return elements[id] ??= {value: '', dataset: {}, hidden: true, add(item) { this.value ||= item.id; }};
    },
  };
  const ctx = vm.createContext({
    document, location, window: { addEventListener() {} }, URLSearchParams,
    Option: function(label, id) { this.id = id; },
    sessionStorage: {setItem(key, value) {data.set(key, JSON.parse(value));}},
  });
  vm.runInContext(catalog, ctx);
  vm.runInContext(studio, ctx);
  return {elements, data, location, events, offers: ctx.window.AurelisOffers};
}

for (const slug of ['essential','signature','prestige','elite']) {
  test('Studio > ' + slug + ' > demande', () => {
    assert.ok(page.includes('href="/studio/?formule=' + slug + '"'));
    const {elements:e, data, location, events, offers} = open(slug);
    assert.equal(e.price.textContent, offers.byId[slug].priceLabel.fr);
    assert.equal(e.advanced?.hidden ?? true, true);
    e.company.value = 'Maison Test';
    e.activity.value = 'Artisan à Mons';
    e.details.value = 'Sur commande';
    e.goal.value = 'Nous contacter';
    e.theme.value = 'Minéral';
    events.input();
    assert.equal(e.name.textContent, 'Maison Test');
    assert.equal(e.sample.dataset.style, 'Minéral');
    assert.equal(data.size, 0);
    e.brief.onsubmit({preventDefault(){}});
    assert.equal(location.url, '/?formule=' + slug + '#project-form');
    const draft = data.get('aurelis-studio-brief');
    assert.equal(draft.offer, slug);
    assert.equal(draft.company, 'Maison Test');
    assert.match(draft.needs, /Artisan à Mons/);
  });
}
test('Une formule inconnue revient au catalogue, le lien de test suit la sélection', () => {
  const {elements:e, events} = open('inconnue&email=example', 'test.vercel.app');
  assert.equal(e.offer.value, 'essential');
  e.offer.value = 'elite';
  events.change();
  assert.equal(new URL(e.advanced.href).search, '?formule=elite');
});
