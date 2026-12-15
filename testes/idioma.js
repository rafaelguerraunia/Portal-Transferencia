// Rodar da raiz do repositório:  node testes/idioma.js
// Testa o Idioma_Traducao (interruptor PT-BR / EN): o dicionário é bem formado, as regras de
// tradução (moldes com {}, "Rótulo: valor", número + palavra, datas, reticências) dão o texto
// certo, o alert passa pela tradução, o doGet põe o arquivo em toda página (uma vez, no <head>,
// com a seção da tela), toda seção fecha e o script compila em cada recorte, toda tela tem o
// [data-idioma] e o idiomaDiagnostico acusa o arquivo ausente ou colado pela metade.
// Sem dependências (Node 18+). A troca na página em si depende de um navegador.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');
const RAIZ = path.resolve(__dirname, '..');

// ---------------- o que é deste projeto ----------------
const CONFIG = {
  idioma: 'src/Idioma_Traducao.html',
  backend: ['src/STO-Backend.gs'],
  // nome no Apps Script → arquivo no repositório
  arquivos: { 'STO-Frontend': 'src/STO-Frontend.html', 'Tema_SmartHub': 'src/Tema_SmartHub.html' },
  comLugar: ['STO-Frontend'],
  // o token passa: a planilha não existe aqui
  preparar: (gs) => { gs.validateToken = () => true; },
  abrir: [{ tela: 'STO-Frontend', e: { parameter: { token: 'tok-teste' } } }],
  minimoEntradas: 200,
  casos: [
    ['Transferência de Material', 'Material Transfer'],                 // exato
    ['  Status   do\nFluxo ', '  Flow Status '],                        // espaços: normaliza, mantém as pontas
    ['Dias Disp Planta BR10', 'Days Avail. Plant BR10'],               // molde
    ['Status do Fluxo — filtrado por: Firme', 'Flow Status — filtered by: Firm'], // trecho do molde também traduz
    ['Prioridade: 0-Crítico', 'Priority: 0-Critical'],                  // rótulo: valor conhecido
    ['Firmado por: JOAO.SILVA', 'Firmed by: JOAO.SILVA'],               // rótulo: valor (dado fica)
    ['Aguardando Confirmação', 'Awaiting Confirmation'],
    ['Solicitar ajuste', 'Request adjustment'],
    ['💾 Salvar Selecionados', '💾 Save Selected']                       // ícone na frente
  ],
  alerta: ['Selecione ao menos um item de STO usando as caixas de seleção à esquerda.\nErro: Timeout',
           'Select at least one STO item using the checkboxes on the left.\nError: Timeout']
};

const fonte = fs.readFileSync(path.join(RAIZ, CONFIG.idioma), 'utf8');
let n = 0;
const ok = m => console.log('ok ' + (++n) + ' — ' + m);

// ---------- 1. o arquivo é HTML e o script não fecha antes da hora ----------
assert(fonte.startsWith('<!--'), 'começa com <!-- (é arquivo HTML no Apps Script)');
const scripts = fonte.match(/<script>([\s\S]*?)<\/script>/g);
assert.strictEqual(scripts.length, 1, 'um <script> só');
const js = scripts[0].slice(8, -9);
ok('arquivo HTML com um único <script>');

// ---------- 2. carrega o script num "navegador" mínimo ----------
function carregar(idiomaGuardado) {
  const alertas = [];
  const el = () => ({ setAttribute() {}, addEventListener() {}, querySelectorAll: () => [], classList: { toggle() {} } });
  const ctx = {
    localStorage: { getItem: () => idiomaGuardado, setItem() {} },
    document: {
      documentElement: { getAttribute: () => null, setAttribute() {}, removeAttribute() {} },
      createElement: el, addEventListener() {}, querySelectorAll: () => []
    },
    MutationObserver: function () { this.observe = () => {}; this.disconnect = () => {}; this.takeRecords = () => []; },
    alert: m => alertas.push(m), confirm: () => true, prompt: () => null,
    Map, RegExp, Object, Array, String
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(js, ctx, { filename: 'Idioma_Traducao.html' });
  return { ctx, alertas };
}
const { ctx, alertas } = carregar('en');
const t = s => ctx.portalIdioma.traduzir(s);
assert.strictEqual(ctx.portalIdioma.atual(), 'en');
assert.strictEqual(carregar(null).ctx.portalIdioma.atual(), 'pt', 'sem escolha guardada abre em PT');
assert.strictEqual(carregar(null).ctx.portalIdioma.traduzir(CONFIG.casos[0][0]), CONFIG.casos[0][0], 'em PT não traduz nada');
ok('carrega sem erro; abre em PT sem escolha guardada e em EN com ela');

// ---------- 3. dicionário bem formado ----------
const dic = vm.runInContext('(' + js.match(/function dicionario\(\) \{[\s\S]*?\n  \}/)[0] + ')()', vm.createContext({}));
const chaves = Object.keys(dic);
assert(chaves.length >= CONFIG.minimoEntradas, 'dicionário com ' + chaves.length + ' entradas');
for (const pt of chaves) {
  const en = dic[pt];
  assert(typeof en === 'string' && en.trim(), 'tradução vazia: ' + pt);
  if (pt.indexOf('{}') < 0) assert.notStrictEqual(en, pt, 'tradução igual ao português (não serve para nada): ' + pt);
  assert.strictEqual(pt, pt.replace(/\s+/g, ' ').trim(), 'chave com espaço repetido ou nas pontas: ' + JSON.stringify(pt));
  const nPt = (pt.match(/\{\}/g) || []).length;
  const refs = en.match(/\{\d*\}/g) || [];
  if (!nPt) assert(!refs.length, 'inglês com {} numa chave sem {}: ' + pt);
  refs.forEach(r => { const i = r.length > 2 ? +r.slice(1, -1) : 0; assert(i <= nPt, r + ' além dos ' + nPt + ' trechos: ' + pt); });
  assert(refs.filter(r => r === '{}').length <= nPt, 'mais {} no inglês que na chave: ' + pt);
  if (nPt) assert(pt.replace(/\{\}/g, '').trim(), 'molde sem texto fixo (o motor ignora): ' + pt);
}
// a mesma chave duas vezes: a segunda apaga a primeira sem aviso
const repetidas = (js.match(/^ {4}"(?:[^"\\]|\\.)*":/gm) || []).filter((c, i, a) => a.indexOf(c) !== i);
assert.deepStrictEqual(repetidas, [], 'chave repetida no dicionário');
ok(chaves.length + ' entradas: nenhuma vazia, nenhum texto igual ao português, sem repetidas, chaves normalizadas, {} coerentes');

// ---------- 4. regras de tradução ----------
const casos = CONFIG.casos.concat([
  ['Carregando...', 'Loading...'],                                     // reticências
  ['terça-feira, 15 de dezembro de 2026', 'Tuesday, December 15, 2026'],
  ['Terça-feira, 15 de dez. de 2026', 'Tuesday, Dec 15, 2026'],
  ['1 de março', 'March 1'],
  ['15/Dez/2026 às 10:30', '15/Dec/2026 at 10:30'],                   // data abreviada dos back-ends, dentro de um molde
  ['CAIXA PAPELAO ONDULADO 30X40', 'CAIXA PAPELAO ONDULADO 30X40'],   // dado não muda
  ['4501234567', '4501234567'],
  ['Segunda de manhã', 'Segunda de manhã']                             // não é data
]);
for (const [pt, en] of casos) assert.strictEqual(t(pt), en, pt);
ok('exato, molde com {}, rótulo: valor, número + palavra, reticências, datas; dado e número ficam como estão');

// ---------- 5. alert / confirm passam pela tradução, linha a linha ----------
ctx.alert(CONFIG.alerta[0]);
assert.deepStrictEqual(alertas, [CONFIG.alerta[1]]);
ok('alert traduzido linha a linha');

// ---------- 6. o doGet põe o arquivo em toda página, só com o dicionário da tela ----------
function servidor() {
  const estado = { arquivo: { getContent: () => fonte } };
  const profundo = (nome) => new Proxy(function () {}, {
    get(alvo, p) {
      if (p === Symbol.toPrimitive || p === 'toString' || p === 'valueOf') return () => '';
      if (p === 'then') return undefined;
      return profundo(nome + '.' + String(p));
    },
    apply() { return profundo(nome + '()'); }
  });
  function saida(conteudo) {
    let c = conteudo;
    const o = { getContent: () => c, setContent: (x) => { c = x; return o; }, setXFrameOptionsMode: () => o,
      setTitle: () => o, addMetaTag: () => o, setSandboxMode: () => o, setFaviconUrl: () => o, setWidth: () => o, setHeight: () => o };
    return o;
  }
  const lerTela = (nome) => {
    const f = CONFIG.arquivos[nome];
    if (!f) throw new Error('Nenhum arquivo HTML com o nome ' + nome);
    return fs.readFileSync(path.join(RAIZ, f), 'utf8');
  };
  const gs = {
    console: { log() {}, warn() {}, error() {}, info() {} }, Logger: { log() {} },
    Session: profundo('Session'), SpreadsheetApp: profundo('SpreadsheetApp'), DriveApp: profundo('DriveApp'),
    PropertiesService: profundo('PropertiesService'), CacheService: profundo('CacheService'), LockService: profundo('LockService'),
    ScriptApp: profundo('ScriptApp'), Utilities: profundo('Utilities'), MailApp: profundo('MailApp'), GmailApp: profundo('GmailApp'),
    UrlFetchApp: profundo('UrlFetchApp'), Drive: profundo('Drive'), Sheets: profundo('Sheets'),
    ContentService: { createTextOutput: (x) => saida(String(x)), MimeType: {} },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' }, SandboxMode: { IFRAME: 'IFRAME' },
      createHtmlOutput: (x) => saida(String(x == null ? '' : x)),
      createHtmlOutputFromFile: (nome) => {
        if (nome === 'Idioma_Traducao') { if (!estado.arquivo) throw new Error('Nenhum arquivo HTML com o nome ' + nome); return estado.arquivo; }
        return saida(lerTela(nome));
      },
      createTemplateFromFile: (nome) => {
        const cru = lerTela(nome);
        // numa passada só: o que o include devolve não é reavaliado, como no Apps Script
        const tpl = { getRawContent: () => cru, evaluate: () => saida(cru.replace(/<\?(!?=)?([\s\S]*?)\?>/g, (m, eco, expr) => {
          const inc = eco && /^\s*include\(\s*['"]([^'"]+)['"]\s*\)\s*;?\s*$/.exec(expr);
          try { return inc ? gs.include(inc[1]) : ''; } catch (e) { return ''; }
        })) };
        return tpl;
      }
    },
    Date, Math, JSON, Object, Array, String, Number, RegExp, Error, Map, Set, Symbol, Promise
  };
  vm.createContext(gs);
  for (const f of CONFIG.backend) vm.runInContext(fs.readFileSync(path.join(RAIZ, f), 'utf8'), gs, { filename: f });
  (CONFIG.preparar || (() => {}))(gs);
  return { gs, estado };
}
const { gs, estado } = servidor();
const abrir = (a) => gs.doGet(a.e).getContent();
const so = (html, chave) => html.indexOf(JSON.stringify(chave) + ':') !== -1;
const telas = (fonte.match(/\/\/ \[tela ([\w-]+)\]/g) || []).map(a => a.slice(9, -1));
const chaveDe = (tela) => {   // uma chave que só existe na seção desta tela
  const ini = fonte.indexOf('// [tela ' + tela + ']'), fim = fonte.indexOf('// [/tela]', ini);
  const m = fonte.slice(ini, fim).match(/^ {4}("(?:[^"\\]|\\.)*"):/m);
  return m && JSON.parse(m[1]);
};
const tamanhos = {};
for (const a of CONFIG.abrir) {
  const html = abrir(a);
  const head = html.search(/<head(\s[^>]*)?>/i), idioma = html.indexOf('window.portalIdioma = {');
  assert(head >= 0 && idioma > head && idioma < html.indexOf('</head>'), a.tela + ': idioma dentro do <head>');
  if (a.depoisDe) assert(html.indexOf(a.depoisDe) > head && html.indexOf(a.depoisDe) < idioma, a.tela + ': idioma depois da camada que já existe');
  assert.strictEqual(html.split('window.portalIdioma = {').length, 2, a.tela + ': uma vez só');
  assert(!/IDIOMA — interruptor/.test(html), 'o cabeçalho do arquivo (para quem edita) não vai para a página');
  const propria = chaveDe(a.tela);
  if (propria) assert(so(html, propria), a.tela + ': leva a própria seção');
  telas.filter(x => x !== a.tela).forEach(x => { const c = chaveDe(x); if (c) assert(!so(html, c), a.tela + ' levou a seção de ' + x); });
  tamanhos[a.tela] = html.length;
}
// sem o arquivo no projeto: a página sai igual, sem o interruptor
estado.arquivo = null;
for (const a of CONFIG.abrir) assert(abrir(a).indexOf('window.portalIdioma') === -1 && /<\/html>/i.test(abrir(a)), a.tela + ' sem o arquivo: abre sem o interruptor');
estado.arquivo = { getContent: () => fonte };
ok('doGet põe o Idioma_Traducao uma vez, dentro do <head>, com a seção comum e a da tela (' + CONFIG.abrir.map(a => a.tela).join(', ') + '); sem o arquivo, a página abre como antes');

// ---------- 7. seções: bem fechadas, com nome de tela que existe, e o script vale em cada recorte ----------
const abertas = fonte.match(/\/\/ \[tela ([\w-]+)\]/g) || [], fechadas = fonte.match(/\/\/ \[\/tela\]/g) || [];
assert(abertas.length >= 1 && abertas.length === fechadas.length, 'toda seção [tela X] fecha com [/tela]');
telas.forEach(x => assert(CONFIG.arquivos[x], 'seção de uma tela que não existe: ' + x));
const inteiro = gs.idiomaDaPagina_('');
telas.forEach(x => assert(inteiro.indexOf('[tela ' + x + ']') !== -1, 'tela desconhecida leva o dicionário inteiro'));
for (const x of telas.concat([''])) {
  const recorte = gs.idiomaDaPagina_(x);
  new vm.Script(recorte.match(/<script>([\s\S]*?)<\/script>/)[1], { filename: 'Idioma_Traducao[' + (x || 'inteiro') + ']' });
  if (!x || telas.length < 2) continue;
  telas.filter(y => y !== x).forEach(y => assert(recorte.indexOf('[tela ' + y + ']') === -1, x + ' levou a seção de ' + y));
  assert(recorte.indexOf('[tela ' + x + ']') !== -1 && recorte.length < inteiro.length, x + ' leva a própria seção, e menos que o inteiro');
}
ok(telas.length + ' seção(ões) de tela fechada(s), cada uma de uma tela que existe; o script compila em todo recorte');

// ---------- 7b. idiomaDiagnostico, rodado do editor, diz qual peça falta ----------
assert.deepStrictEqual(Array.from(gs.idiomaDiagnostico()), [], 'tudo certo: nenhum erro');
estado.arquivo = { getContent: () => fonte.slice(0, Math.floor(fonte.length / 2)) };
assert(/incompleto/.test(gs.idiomaDiagnostico().join(' ')), 'colado pela metade');
estado.arquivo = null;
const semArquivo = gs.idiomaDiagnostico().join(' ');
assert(/Não há arquivo HTML chamado Idioma_Traducao/.test(semArquivo) && /não pôs o interruptor/.test(semArquivo), 'sem o arquivo');
estado.arquivo = { getContent: () => fonte };
ok('idiomaDiagnostico: tudo certo, arquivo colado pela metade e arquivo ausente');

// ---------- 8. toda tela marca no cabeçalho onde o interruptor mora ----------
for (const tela of CONFIG.comLugar) {
  assert(/<span data-idioma[ =>]/.test(fs.readFileSync(path.join(RAIZ, CONFIG.arquivos[tela]), 'utf8')), tela + ' sem [data-idioma]');
}
ok('as telas têm o [data-idioma] no cabeçalho: ' + CONFIG.comLugar.join(', '));

console.log('\nTODOS OS ' + n + ' TESTES DO IDIOMA PASSARAM');
