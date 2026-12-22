// Rodar da raiz do repositório:  node testes/carga_quebrada.js
// A carga quebrada (BR14): a marca da Pré-Agendamento chega à coluna AO, e a STO que já tem carga e
// não tem aprovação aparece como "Carga quebrada: aprovar". Sem dependências (Node 18+).
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = path.resolve(__dirname, '..', 'src');

const aba = (rows) => ({
  getLastRow: () => rows.length, getLastColumn: () => rows[0].length, getMaxColumns: () => rows[0].length,
  getRange: (l, c, n = 1, k = 1) => ({ getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: k }, (_, j) => rows[l - 1 + i][c - 1 + j])) }),
  getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()), getDisplayValues: () => rows.map((r) => r.map(String)) })
});
const abas = {};
const ctx = vm.createContext({ console, SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => abas[n] || null }) },
  Session: { getScriptTimeZone: () => 'America/Sao_Paulo' }, Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) } });
['Sync.gs', 'STO-Backend.gs', 'Firmar.gs', 'Calculo.gs'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f }));

// ---------- 1. a Pré-Agendamento (B = PO / Item / SL, P = Valido?, T = Separado, a quebra no fim) ----------
const cab = Array.from({ length: 47 }, (_, i) => 'c' + i);
cab[46] = 'Novo Item da Quebra';
const pre = (po, novo, separado = '', valido = 'Valido') => { const r = Array(47).fill(''); r[1] = po; r[15] = valido; r[19] = separado; r[46] = novo; return r; };
const linhas = [cab,
  pre('4900012001 / 10 / 1', '', 'Sim'),                      // a carga original
  pre('4900012001 / 20 / 1', '4900012001 / 20 / 1'),          // a quebrada, com o número já no SAP
  pre('4900012002 / 10 / 1', '4900012002 / 30 / 1'),          // o número novo ainda não existe no SAP
  pre('4900012003 / 20 / 1', '4900012003 / 20 / 1', '', 'Desmarcado')];
const ao = (doc, item) => {
  const ix = ctx.ptIndexPreAgend_(); assert.ok(ix.ok, ix.motivo);
  const l = Array(24).fill(''); l[6] = doc; l[7] = item; l[13] = 'M1'; l[20] = 1;
  const out = ctx.ptCalcularLinha_(l, { preAgend: ix.mapa }, new Date());
  return [out.AO, out.AP];
};
abas['Pré-Agendamento'] = aba(linhas);
assert.deepStrictEqual(ao(4900012001, 10), ['Sim', 'Sim']);
assert.deepStrictEqual(ao(4900012001, 20), ['Sim (quebrada)', 'Não']);
assert.deepStrictEqual(ao(4900012002, 10), ['Sim', 'Não']);
assert.deepStrictEqual(ao(4900012003, 20), ['Não', 'Não'], 'a carga desfeita não conta');
abas['Pré-Agendamento'] = aba(linhas.map((r) => r.slice(0, 46)));
assert.deepStrictEqual(ao(4900012001, 20), ['Sim', 'Não'], 'a base sem a coluna continua como antes');
console.log('ok 1 — a marca da carga quebrada chega à coluna Pré Agendado?');

// ---------- 2. o status da tela ----------
const COLS = ['Origem', 'Documento', 'Item', 'Schedule Line', 'Deliv Date', 'Order Quantity', 'Pré Agendado?', 'Separado?',
  'Deliv Date - Confirmação Planejamento (SMART HUB)', 'Qtd - Confirmação Planejamento (SMART HUB)'];
const D = new Date('2026-12-28T12:00:00Z');
abas['Pagina Transferência'] = aba([COLS,
  ['ME2W', 1, 20, 1, D, 100, 'Sim (quebrada)', 'Não', '', ''],
  ['ME2W', 2, 20, 1, D, 100, 'Sim (quebrada)', 'Sim', D, 100],
  ['ME2W', 3, 10, 1, D, 100, 'Sim', 'Não', '', ''],
  ['ME5A', 4, 10, 1, D, 100, 'Sim (quebrada)', 'Não', '', '']]);
const tela = Object.fromEntries(ctx.getTransferData().map((r) => [r.doc, [r.alerta, r.statusFluxo.split(' | ')[0]]]));
assert.deepStrictEqual(JSON.parse(JSON.stringify(tela)), {
  1: ['Carga quebrada: aprovar', 'Pré-Agendado'], 2: ['Firme', 'Separado'],
  3: ['Aguardando Confirmação', 'Pré-Agendado'], 4: ['Pendente Criação STO', 'Pré-Agendado'] });
console.log('ok 2 — só a quebrada sem aprovação pede para aprovar');
