
const SPREADSHEET_ID = "1Beq9Gwq3l1o19r1t-yfX-_IVMTDBi8FPUsALGc58YtM";
const SHEET_NAME = "Pagina Transferência";
const SHEET_TOKENS = "Tokens_Link";

// A régua de prioridade. A automática sai dos dias de cobertura na planta destino a cada
// leitura; só a escolhida à mão no portal fica gravada, com a marca " (manual)" — o valor
// sem a marca é a automática que o Salvar antigo congelava, e é ignorado.
// O Pré-Agendamento do Portal de Pedidos (prioridadeSto_, Shipment_Backend) repete esta régua e
// a marca: mudou aqui, mude lá.
const PRIORIDADES = ["0-Crítico", "1-Urgente", "2-Alto", "3-Normal", "4-Baixo"];
const PRIORIDADE_MANUAL = " (manual)";

// Permite que o template puxe outro arquivo HTML do projeto com
// <?!= include('NomeDoArquivo') ?>. O STO-Frontend usa para carregar o
// Tema_SmartHub (aparência comum aos portais) sem inflar o próprio arquivo.
//
// Este projeto tem a PRÓPRIA cópia do Tema_SmartHub: ele lê outra planilha
// (SPREADSHEET_ID acima) e é um projeto Apps Script separado do Portal de
// Pedidos, mesmo morando na mesma pasta no disco. Ao mexer no tema, atualize
// as duas cópias.
function include(nomeDoArquivo) {
  return HtmlService.createHtmlOutputFromFile(nomeDoArquivo).getContent();
}

// De quando é o extrato do SAP que alimenta esta tela — o equivalente ao
// "Data da base de dados" do Portal de Desvios, mas lido daqui: aquele portal
// mede os arquivos da planilha de Pedidos, e esta lê outra base.
//
// A fonte é o próprio Sync.gs: a cada sincronização ele guarda, por base, o
// getLastUpdated() do .xlsx de origem na chave SYNC_<aba> (ver chaveSync). A
// data que interessa é a MAIS RECENTE entre elas — a base só fica pronta quando
// o último arquivo chega, e é essa extração que marca o momento em que o
// conjunto passou a valer.
//
// Devolve { iso, display } ou null. Nunca lança: a data é contexto e não pode
// impedir o portal de abrir.
function staBaseDados() {
  try {
    if (typeof BASES === 'undefined' || typeof chaveSync !== 'function') return null;

    var props = PropertiesService.getScriptProperties();
    var maisRecente = null;

    BASES.forEach(function (base) {
      var carimbo = props.getProperty(chaveSync(base));
      if (!carimbo) return;
      var ms = Number(carimbo);
      if (!isFinite(ms) || ms <= 0) return;
      if (maisRecente === null || ms > maisRecente) maisRecente = ms;
    });

    if (maisRecente === null) return null;

    var d = new Date(maisRecente);
    var meses = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    var fuso = (typeof TIMEZONE !== 'undefined') ? TIMEZONE : 'America/Sao_Paulo';
    var dia = Utilities.formatDate(d, fuso, 'dd');
    var mes = meses[Number(Utilities.formatDate(d, fuso, 'MM')) - 1];
    var ano = Utilities.formatDate(d, fuso, 'yyyy');
    var hora = Utilities.formatDate(d, fuso, 'HH:mm');

    return { iso: d.toISOString(), display: dia + '/' + mes + '/' + ano + ' às ' + hora };
  } catch (err) {
    console.error('staBaseDados: ' + err);
    return null;
  }
}

function doGet(e) {
  if (!e || !e.parameter || !e.parameter.token) {
    return ContentService.createTextOutput("Erro: Link inválido. Token de acesso não fornecido.");
  }
  
  const isValid = validateToken(e.parameter.token);
  if (!isValid) {
    return ContentService.createTextOutput("Erro: Acesso negado. Token expirado ou inexistente.");
  }

  // O nome tem de bater com o do arquivo no editor do Apps Script (STO-Frontend),
  // que é também o do disco. Divergir aqui derruba o doGet inteiro.
  const template = telaTemplate_('STO-Frontend');
  return comIdioma_(template.evaluate()
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .setTitle("Portal de Transferência de Material"));
}

// ============================================================================
// IDIOMA — interruptor PT-BR / EN (dez/2026). Ver o arquivo Idioma_Traducao.
//
// O doGet passa a página por comIdioma_, que põe o Idioma_Traducao logo depois do <head>.
// As telas não fazem include dele: só têm o lugar do interruptor ([data-idioma]).
// NUNCA LANÇA: sem o arquivo no projeto, ou com qualquer erro aqui, a página sai como
// sempre saiu, em português e sem o interruptor.
// ============================================================================

// A tela que o doGet está montando (telaTemplate_). Diz ao idiomaDaPagina_ qual seção do
// dicionário mandar. Vazia: o dicionário inteiro.
var IDIOMA_TELA_ = '';

function telaTemplate_(nome) {
  IDIOMA_TELA_ = nome;
  return HtmlService.createTemplateFromFile(nome);
}

function comIdioma_(saida) {
  try {
    if (!saida || typeof saida.getContent !== 'function') return saida;
    const html = String(saida.getContent() || '');
    const head = html.match(/<head(\s[^>]*)?>/i);
    const idioma = head ? idiomaDaPagina_(IDIOMA_TELA_) : '';
    if (!idioma) return saida;
    const pos = head.index + head[0].length;
    saida.setContent(html.slice(0, pos) + idioma + html.slice(pos));
  } catch (err) {
    console.warn('comIdioma_: página sai sem o interruptor PT-BR / EN — ' + err);
  }
  return saida;
}

function idiomaArquivo_() {
  try {
    return HtmlService.createHtmlOutputFromFile('Idioma_Traducao').getContent();
  } catch (err) {
    return '';
  }
}

// O Idioma_Traducao como vai para a página: sem o comentário de cabeçalho (é para quem edita o
// arquivo) e com o dicionário da seção comum mais o da tela. As seções "// [tela X]" das outras
// telas saem. Tela desconhecida leva tudo, que é o certo, só mais pesado.
function idiomaDaPagina_(tela) {
  const html = idiomaArquivo_().replace(/^\s*<!-- =+[\s\S]*?-->\s*/, '');
  return html.replace(/[ \t]*\/\/ \[tela ([\w-]+)\][\s\S]*?\/\/ \[\/tela\][ \t]*\r?\n?/g, function (bloco, nome) {
    return !tela || nome === tela ? bloco : '';
  });
}

/**
 * Rode no editor quando o botão PT-BR | EN não aparecer. Confere, no código SALVO, cada peça:
 * o arquivo Idioma_Traducao inteiro, o script dele sem erro em cada tela, e o doGet pondo o
 * interruptor na página. O link /exec usa a versão PUBLICADA: com tudo ✓ aqui e o botão sumido
 * lá, falta publicar uma nova versão.
 */
function idiomaDiagnostico() {
  const erros = [];
  const arquivo = idiomaArquivo_();
  if (!arquivo) {
    erros.push('Não há arquivo HTML chamado Idioma_Traducao no projeto (Arquivo → Novo → HTML, com esse nome exato).');
  } else if (arquivo.indexOf('window.portalIdioma') === -1 || !/<\/script>\s*$/.test(arquivo)) {
    erros.push('O Idioma_Traducao está incompleto ou com outro conteúdo: apague o conteúdo e cole de novo o Idioma_Traducao inteiro.');
  } else {
    const telas = (arquivo.match(/\/\/ \[tela [\w-]+\]/g) || []).map(function (m) { return m.slice(9, -1); });
    telas.concat(['']).forEach(function (tela) {
      const script = (idiomaDaPagina_(tela).match(/<script>([\s\S]*)<\/script>/) || [])[1] || '';
      try { new Function(script); } catch (e) { erros.push('O script do Idioma_Traducao tem erro (' + (tela || 'dicionário inteiro') + '): ' + e); }
    });
    console.log('✓ Idioma_Traducao: ' + Math.round(arquivo.length / 1024) + ' KB, ' + telas.length + ' seções de tela, script sem erro');
  }
  let conteudo = '<!DOCTYPE html><html><head></head><body></body></html>';
  comIdioma_({ getContent: function () { return conteudo; }, setContent: function (c) { conteudo = c; } });
  if (conteudo.indexOf('window.portalIdioma') === -1) erros.push('O STO-Backend salvo não pôs o interruptor na página.');
  else if (typeof doGet === 'function' && String(doGet).indexOf('comIdioma_') === -1) erros.push('O doGet salvo não passa a página pelo comIdioma_: cole o arquivo do doGet novo.');
  else console.log('✓ STO-Backend põe o interruptor em toda página');
  if (erros.length) erros.forEach(function (e) { console.log('✗ ' + e); });
  else console.log('Tudo certo no código salvo. Se o botão não aparece no link, publique uma nova versão: ' +
                  'Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar.');
  return erros;
}

function validateToken(tokenInput) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(SHEET_TOKENS);
  if (!sheet) return false;
  
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][1] === tokenInput) return true;
  }
  return false;
}

function formatCustomDate(dateObj) {
  if (!dateObj || !(dateObj instanceof Date)) return dateObj || "";
  const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = months[dateObj.getMonth()];
  const year = dateObj.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatIsoDate(dateObj) {
  if (!dateObj || !(dateObj instanceof Date)) return "";
  const d = String(dateObj.getDate()).padStart(2, '0');
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const y = dateObj.getFullYear();
  return `${y}-${m}-${d}`;
}

// "4.500.123.456" / "4 500 123 456" -> "4500123456". Devolve "" se nao for numero.
function somenteNumero(txt) {
  const s = String(txt === null || txt === undefined ? "" : txt).trim();
  if (/^\d+$/.test(s)) return s;
  if (/^\d{1,3}([.,\s]\d{3})+$/.test(s)) return s.replace(/[.,\s]/g, "");
  return "";
}

// Numero de serie da planilha (epoca 30/12/1899) a partir de um Date valido.
function serialDaData(dateObj) {
  const ms = dateObj.getTime();
  if (isNaN(ms)) return null;
  return Math.round((ms - new Date(1899, 11, 30).getTime()) / 86400000);
}

// Documento / Item / Schedule Line sao sempre numericos, mas basta a celula herdar
// um formato de data para o getValues() devolver um Date no lugar do numero - e,
// como documento SAP e grande demais para virar data, esse Date nasce invalido e
// chegava no portal como o texto "Invalid Date". Nesses casos o texto exibido na
// planilha ainda mostra o numero certo, entao ele vira a fonte de verdade; se nem
// ele servir, reconstruimos o numero de serie a partir da data.
function normalizarNumeroDoc(valor, exibido) {
  if (valor instanceof Date) {
    const doTexto = somenteNumero(exibido);
    if (doTexto) return doTexto;
    const serial = serialDaData(valor);
    return serial === null ? "" : String(serial);
  }
  if (typeof valor === "number") {
    if (!isFinite(valor)) return "";
    // toFixed evita que documentos longos virem notacao cientifica (4.5e+9).
    return Number.isInteger(valor) ? valor.toFixed(0) : String(valor);
  }
  const s = String(valor === null || valor === undefined ? "" : valor).trim();
  if (/^invalid date$/i.test(s)) return "";
  return somenteNumero(s) || s;
}

function lerNumeroDoc(row, displayRow, col) {
  if (col === -1) return "";
  return normalizarNumeroDoc(row[col], displayRow ? displayRow[col] : "");
}

function getTransferData() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  const range = sheet.getDataRange();
  const data = range.getValues();
  // Texto exibido na celula: usado para recuperar Documento/Item/Schedule Line
  // quando a celula esta com formato de data e o getValues() devolve um Date.
  const display = range.getDisplayValues();
  if (data.length === 0) return [];

  const headers = data[0].map(h => String(h).trim());
  const colConfDate = headers.indexOf("Deliv Date - Confirmação Planejamento (SMART HUB)");
  const colConfQty = headers.indexOf("Qtd - Confirmação Planejamento (SMART HUB)");
  const colFlagConf = headers.indexOf("Confirmação Smarthub");
  const colPrioridade = headers.indexOf("Prioridade Smarthub"); 
  const colCausa = headers.indexOf("Causa de Desvio");
  const colOrigem = headers.indexOf("Origem");
  const colDocumento = headers.indexOf("Documento");
  const colItem = headers.indexOf("Item");
  const colSched = headers.indexOf("Schedule Line");
  const colPlantaDestino = headers.indexOf("Planta_ Destino");
  const colDelivDate = headers.indexOf("Deliv Date");
  const colDocDate = headers.indexOf("Document Date");
  const colMaterial = headers.indexOf("Material");
  const colShortText = headers.indexOf("Short Text");
  const colOrderUnit = headers.indexOf("Order Unit");
  const colOrderQty = headers.indexOf("Order Quantity");
  const colDeletada = headers.indexOf("Deletada?");
  const colCompleta = headers.indexOf("Completa?");
  const colReqSemana = headers.indexOf("Req Semana");
  const colEstqDestino = headers.indexOf("Estoque na Planta Destino");
  const colStatusEstoque = headers.indexOf("Há Estoque para Semana?");
  const colDiasEstoque = headers.indexOf("Dias Disponiveis em Estoque");
  const colEstqBR14 = headers.indexOf("Estoque BR14 Destinado para Planta");
  const colEstqConjunto = headers.indexOf("Estoque Conjunto de Plantas");
  const colEstqBR14Sub = headers.indexOf("Estoque BR14 Sub Destinado para Planta");
  const colDiasDispBR14 = headers.indexOf("Dias Disponiveis na BR14");
  const colQtdPedidos = headers.indexOf("Qtd Pedidos Abertos");
  const colListaPedidos = headers.indexOf("Lista de Pedidos");
  const colFornPedido = headers.indexOf("Fornecedor Pedido");
  const colDelivPedido = headers.indexOf("Deliver Date Pedido");
  const colQtdPedidoItem = headers.indexOf("Qtd. Pedido");
  const colPlantaPedido = headers.indexOf("Planta Pedido");
  const colInspQualidade = headers.indexOf("Insp Qualidade"); 
  // "Próximo Consumo": a data em que o material volta a ser consumido. A coluna é MISTA —
  // Date quando há consumo na janela, texto ("Fora do Período de 30 Dias") quando não —, e
  // as duas grafias do cabeçalho existem porque o acento se perde em export e em cópia de
  // aba. Coluna ausente cai no -1 de sempre: o card simplesmente não monta a faixa.
  let colProxConsumo = headers.indexOf("Próximo Consumo");
  if (colProxConsumo === -1) colProxConsumo = headers.indexOf("Proximo Consumo");
  
  // COLUNAS NOVAS - LÓGICA DE STATUS DO FLUXO
  let colPreAgendado = headers.indexOf("Pré Agendado?");
  if (colPreAgendado === -1) colPreAgendado = headers.indexOf("Pré-Agendado?");
  if (colPreAgendado === -1) colPreAgendado = headers.indexOf("Pré Agendado");
  if (colPreAgendado === -1) colPreAgendado = headers.indexOf("Pré-Agendado");
  let colSeparado = headers.indexOf("Separado?");
  if (colSeparado === -1) colSeparado = headers.indexOf("Separado");
  const colStatusTransporte = headers.indexOf("Status Transporte");
  const colIssuedQty = headers.indexOf("Issued Quantity");
  const colQtyDelivered = headers.indexOf("Qty Delivered");
  const colQtyReceived = headers.indexOf("Quantity Received");

  const antecipadas = lerAntecipacoesDd_(ss);
  let portalData = [];
  const hoje = new Date();
  hoje.setHours(0,0,0,0);
  const limite7d = new Date(hoje.getTime() + 7 * 24 * 60 * 60 * 1000);

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const confDate = colConfDate !== -1 ? row[colConfDate] : "";
    const confQty = colConfQty !== -1 ? row[colConfQty] : "";
    const confFlag = colFlagConf !== -1 ? row[colFlagConf] : "";
    let prioridade = colPrioridade !== -1 ? row[colPrioridade] : "";
    let causaDesvio = colCausa !== -1 ? row[colCausa] : "";
    const origemRaw = colOrigem !== -1 ? row[colOrigem] : "";
    const displayRow = display[i];
    const documento = lerNumeroDoc(row, displayRow, colDocumento);
    const itemNum = lerNumeroDoc(row, displayRow, colItem);
    const schedNum = lerNumeroDoc(row, displayRow, colSched);
    const plantaDestino = colPlantaDestino !== -1 ? row[colPlantaDestino] : "";
    const delivDate = colDelivDate !== -1 ? row[colDelivDate] : "";
    const docDate = colDocDate !== -1 ? row[colDocDate] : "";
    const material = colMaterial !== -1 ? row[colMaterial] : "";
    const shortText = colShortText !== -1 ? row[colShortText] : "";
    const orderUnit = colOrderUnit !== -1 ? row[colOrderUnit] : "";
    const orderQty = colOrderQty !== -1 ? row[colOrderQty] : "";
    const deletada = colDeletada !== -1 ? row[colDeletada] : "";
    const completa = colCompleta !== -1 ? row[colCompleta] : "";
    const reqSemana = colReqSemana !== -1 ? row[colReqSemana] : "";
    const estqDestino = colEstqDestino !== -1 ? row[colEstqDestino] : "";
    const diasEstoque = colDiasEstoque !== -1 ? row[colDiasEstoque] : "";
    const estqBR14 = colEstqBR14 !== -1 ? row[colEstqBR14] : "";
    const estqConjunto = colEstqConjunto !== -1 ? row[colEstqConjunto] : "";
    const estqBR14Sub = colEstqBR14Sub !== -1 ? row[colEstqBR14Sub] : "";
    const diasDispBR14 = colDiasDispBR14 !== -1 ? row[colDiasDispBR14] : "";
    const qtdPedidosAbertos = colQtdPedidos !== -1 ? row[colQtdPedidos] : 0;
    const listaPedidos = colListaPedidos !== -1 ? row[colListaPedidos] : "";
    const fornPedido = colFornPedido !== -1 ? row[colFornPedido] : "";
    const delivPedido = colDelivPedido !== -1 ? row[colDelivPedido] : "";
    const qtdPedidoItem = colQtdPedidoItem !== -1 ? row[colQtdPedidoItem] : "";
    const plantaPedido = colPlantaPedido !== -1 ? row[colPlantaPedido] : "";
    const inspQualidade = colInspQualidade !== -1 ? row[colInspQualidade] : "";
    // O formatCustomDate devolve "14/Set/2026" para Date e deixa passar intacto o que não
    // for Date — o texto da sentinela e o serial numérico da célula seguem crus para a tela,
    // que sabe ler os três (ver shDataConsumo no Tema_SmartHub).
    const proximoConsumo = colProxConsumo !== -1 ? formatCustomDate(row[colProxConsumo]) : "";

    if (documento === "") continue;
    let origemFinal = origemRaw === "ME5A" ? "REQ" : (origemRaw === "ME2W" ? "STO" : "OUTRO");
    const isDeletedOrCompleted = (deletada !== "" || completa !== "");
    const hasConfirmation = (confDate !== "" || confQty !== "" || confFlag !== "");
    if (isDeletedOrCompleted && !hasConfirmation) continue;

    // --- CÁLCULO DAS DUAS LÓGICAS DO STATUS DO FLUXO (NOVO) ---
    let preAgendado = colPreAgendado !== -1 ? String(row[colPreAgendado]).trim().toLowerCase() : "";
    const quebrada = preAgendado === "sim (quebrada)";   // PT_PRE_QUEBRADA, do Calculo.gs
    if (quebrada) preAgendado = "sim";
    let separado = colSeparado !== -1 ? String(row[colSeparado]).trim().toLowerCase() : "";
    let statusTransporte = colStatusTransporte !== -1 ? String(row[colStatusTransporte]).trim() : "";

    let statusFluxo1 = "";
    if (statusTransporte !== "") {
        statusFluxo1 = statusTransporte;                 // estágio mais avançado
    } else if (preAgendado === "sim" && separado === "sim") {
        statusFluxo1 = "Separado";
    } else if (preAgendado === "sim") {
        statusFluxo1 = "Pré-Agendado";
    }

    let sq = Number(String(orderQty).replace(/,/g, '')) || 0;
    let iq = colIssuedQty !== -1 ? Number(String(row[colIssuedQty]).replace(/,/g, '')) || 0 : 0;
    let dq = colQtyDelivered !== -1 ? Number(String(row[colQtyDelivered]).replace(/,/g, '')) || 0 : 0;
    let rq = colQtyReceived !== -1 ? Number(String(row[colQtyReceived]).replace(/,/g, '')) || 0 : 0;

    let statusFluxo2 = "-";
    if (sq === iq && iq === dq && dq === rq && sq > 0) {
        statusFluxo2 = "Fluxo Concluído com Sucesso";
    } else if (sq > 0 && iq === 0) {
        statusFluxo2 = "Pendente de Separação";
    } else if (iq === sq && dq === 0 && rq === 0 && sq > 0) {
        statusFluxo2 = "Trânsito Físico (Full)";
    } else if (iq > 0 && dq === iq && rq === 0) {
        statusFluxo2 = "Trânsito Documentado";
    } else if (rq > dq || rq > iq) {
        statusFluxo2 = "Divergência (Sobra Física)";
    } else if (rq > 0 && (rq < dq || rq < iq)) {
        statusFluxo2 = "Divergência (Falta Física)";
    } else if (rq > 0 && rq < sq) {
        statusFluxo2 = "Recebimento Parcial";
    } else if (iq > 0 && iq < sq) {
        statusFluxo2 = "Envio Parcial";
    }

    let statusFluxoFinal = statusFluxo2;
    if (statusFluxo1 !== "") {
        statusFluxoFinal = statusFluxo1 + " | " + statusFluxo2;
    }
    // -----------------------------------------------------------

    // --- ALERTA DE PLANEJAMENTO ---
    let alertaStatus = "Firme";
    const dConfIso = formatIsoDate(confDate);
    const dSapIso = formatIsoDate(delivDate);
    const qConfNum = Number(String(confQty).replace(/,/g, ''));
    const qSapNum = Number(String(orderQty).replace(/,/g, ''));

    if (isDeletedOrCompleted && hasConfirmation) {
      alertaStatus = "Revisão Urgente(Completo/Cancelado)";
    } else {
      if (origemFinal === "REQ") alertaStatus = "Pendente Criação STO";
      else {
         // Já tem Cód. Carga e ninguém aprovou: é o Item/SL que nasceu de uma carga quebrada.
         if (confDate === "" && confQty === "") alertaStatus = quebrada ? "Carga quebrada: aprovar" : "Aguardando Confirmação";
         else if (dConfIso !== dSapIso || qConfNum !== qSapNum) alertaStatus = "Solicitar ajuste";
         else alertaStatus = "Firme";
      }
    }

    // --- LÓGICA: STATUS ESTOQUE UNIFICADO ---
    let req = Number(String(reqSemana).replace(/,/g, '')) || 0;
    let estqPlanta = Number(String(estqDestino).replace(/,/g, '')) || 0;
    let estqBR14Num = Number(String(estqBR14).replace(/,/g, '')) || 0;
    let rompePlanta = estqPlanta < req;
    let rompeGlobal = (estqPlanta + estqBR14Num) < req;

    let sumBRX = 0;
    let sumBR14 = 0;
    let hasAtrasado = false;
    let hasMaior7d = false;
    let arrPlanta = String(plantaPedido).split('|').map(s=>s.trim());
    let arrDeliv = String(delivPedido).split('|').map(s=>s.trim());
    let arrQtd = String(qtdPedidoItem).split('|').map(s=>s.trim());

    for(let j = 0; j < arrQtd.length; j++){
      if(!arrQtd[j]) continue;
      let q = Number(arrQtd[j].replace(/,/g, '')) || 0;
      let dP = new Date(arrDeliv[j]);
      if(dP < hoje) hasAtrasado = true;
      if(dP > limite7d) hasMaior7d = true;

      if(dP <= limite7d) { 
        if(arrPlanta[j] === plantaDestino) sumBRX += q;
        else sumBR14 += q; 
      }
    }

    let statusEstoqueCalc = "";
    let isSalvoBRX = rompePlanta && ((estqPlanta + sumBRX) >= req);
    let isSalvoBR14 = rompePlanta && !isSalvoBRX && ((estqPlanta + sumBRX + estqBR14Num + sumBR14) >= req);

    if (!rompePlanta) {
        statusEstoqueCalc = "✅ Suficiente (Físico)";
    } else if (isSalvoBRX) {
        statusEstoqueCalc = `📦 Salvo por Pedidos ${plantaDestino}`;
    } else if (isSalvoBR14) {
        statusEstoqueCalc = "📦 Salvo por Pedidos BR14";
    } else {
        let abertos = Number(qtdPedidosAbertos) || 0;
        if (abertos === 0) {
            if (rompeGlobal) statusEstoqueCalc = "🚨 R.R.T";
            else statusEstoqueCalc = "⚠️ R.R.P. s/ Pedidos"; 
        } else {
            if (sumBRX === 0 && sumBR14 === 0 && hasMaior7d) {
                statusEstoqueCalc = "🚨 R.R.P. c/ Pedidos Atrasados";
            } else {
                if ((estqPlanta + sumBRX + estqBR14Num + sumBR14) < req) statusEstoqueCalc = "🚨 R.R.T";
                else statusEstoqueCalc = "⚠️ R.R.P. c/ Pedidos";
            }
        }
    }

    // --- PRIORIDADE: a manual do portal, senão a automática de agora ---
    const prioridadeAuto = prioridadeAuto_(diasEstoque);
    const prioridadeManual = prioridadeManual_(prioridade);
    prioridade = prioridadeManual || prioridadeAuto;

    const urgencia = urgenciaSto_(formatIsoDate(docDate), formatIsoDate(delivDate),
                                  antecipadas.get(montarChave(documento, itemNum, schedNum)));

    if (!causaDesvio) {
        let autoCausas = [];
        if (confQty !== "" && qConfNum !== qSapNum) autoCausas.push("Quantidade alterada");
        if ((Number(inspQualidade)||0) > 0) autoCausas.push("Material em QI");
        if (statusEstoqueCalc === "🚨 R.R.T" && (Number(qtdPedidosAbertos)||0) === 0) autoCausas.push("Falta de Pedido");
        if (statusEstoqueCalc === "🚨 R.R.T") autoCausas.push("Falta de estoque");
        if (hasAtrasado) autoCausas.push("Pedido Atrasado");
        
        if (confDate && delivDate) {
             let cD = new Date(confDate).getTime();
             let sD = new Date(delivDate).getTime();
             if (cD < sD) autoCausas.push("Antecipação de transferência");
             if (cD > sD) autoCausas.push("Postergação de transferência");
        }
        if (urgencia) autoCausas.push(urgencia);
        
        causaDesvio = autoCausas.length > 0 ? autoCausas.join(" | ") : "";
    }

    let leadTimeTxt = "-";
    if (delivDate instanceof Date && docDate instanceof Date) {
      const diasCorridos = Math.round((delivDate - docDate) / (1000 * 60 * 60 * 24));
      const diasUteis = calcBusinessDays(docDate, delivDate);
      leadTimeTxt = `${diasCorridos} d. corridos / ${diasUteis} d. úteis`;
    }

    portalData.push({
      rowIndex: i + 1,
      alerta: alertaStatus,
      statusEstqUnificado: statusEstoqueCalc,
      statusFluxo: statusFluxoFinal, // INCLUÍDO NO PAYLOAD DO FRONT
      // Cru, separado do statusFluxo: o rastreio precisa do status de transporte
      // sozinho para posicionar o caminhão na régua de steps.
      statusTransporte: statusTransporte,
      planta: plantaDestino,
      origem: origemFinal,
      doc: documento,
      item: itemNum,
      sched: schedNum,
      matCod: material,
      matDesc: shortText,
      qtySap: orderQty,
      unitSap: orderUnit,
      dataSap: formatCustomDate(delivDate), 
      dataSapIso: formatIsoDate(delivDate), 
      docDateIso: formatIsoDate(docDate), 
      hasAtrasado: hasAtrasado,
      leadTime: leadTimeTxt,
      reqSemana: reqSemana,
      estqDestino: estqDestino,
      diasEstq: diasEstoque,
      estqBR14: estqBR14,
      estqConjunto: estqConjunto,
      confDateIso: formatIsoDate(confDate), 
      confQty: confQty,
      confFlag: confFlag, 
      prioridade: prioridade,
      prioridadeAuto: prioridadeAuto,
      prioridadeManual: !!prioridadeManual,
      urgencia: urgencia,
      causaDesvio: causaDesvio, 
      qtdPedidosAbertos: qtdPedidosAbertos,
      listaPedidos: listaPedidos,
      fornPedido: fornPedido,
      delivPedido: delivPedido,
      qtdPedidoItem: qtdPedidoItem,
      plantaPedido: plantaPedido,
      estqBR14Sub: estqBR14Sub,
      diasDispBR14: diasDispBR14,
      inspQualidade: inspQualidade,
      proximoConsumo: proximoConsumo
    });
  }

  portalData.sort((a, b) => {
    let dateA = a.dataSapIso || "9999-99-99"; 
    let dateB = b.dataSapIso || "9999-99-99";
    return dateA.localeCompare(dateB);
  });
  return portalData;
}

// Dias de cobertura na planta destino -> prioridade. Texto que não é número nem rótulo
// conhecido (vazio, #N/A) fica sem prioridade: antes virava 0 dia, ou seja, Crítico.
function prioridadeAuto_(diasEstoque) {
  const s = String(diasEstoque == null ? "" : diasEstoque).trim();
  const dias = /Sem Consumo|Superior/i.test(s) ? 999 : parseFloat(s);
  if (isNaN(dias)) return "";
  return dias <= 1 ? "0-Crítico" : dias <= 4 ? "1-Urgente" : dias <= 7 ? "2-Alto"
       : dias <= 15 ? "3-Normal" : "4-Baixo";
}

// "2-Alto (manual)" -> "2-Alto". Qualquer outra coisa (vazio, a automática congelada) -> "".
function prioridadeManual_(v) {
  const s = String(v == null ? "" : v).trim();
  return PRIORIDADES.find(p => s === p + PRIORIDADE_MANUAL) || "";
}

// Do store, por chave: o dia da sincronização que viu a Delivery Date ANTECIPADA (a
// anterior, Ult.Alteração Deliver Date, depois da atual). Só lê: é a abertura da tela.
function lerAntecipacoesDd_(ss) {
  const mapa = new Map();
  const aba = ss.getSheetByName(ABA_STORE);
  if (!aba || aba.getLastRow() < 2 || aba.getMaxColumns() < ST_DT_ALT_DD + 1) return mapa;
  const n = aba.getLastRow() - 1;
  const chaves = aba.getRange(2, ST_CHAVE + 1, n, 1).getValues();
  const dd = aba.getRange(2, ST_ULT_DD + 1, n, 2).getValues();
  for (let i = 0; i < n; i++) {
    const anterior = formatIsoDate(dd[i][0]), quando = formatIsoDate(dd[i][1]);
    if (anterior && quando) mapa.set(String(chaves[i][0]).trim(), { anteriorIso: anterior, quandoIso: quando });
  }
  return mapa;
}

// Fast Track: entrega a 1 dia (corrido) de quando a STO foi criada ou de quando a
// Delivery Date foi antecipada. Emergencial: no mesmo dia (ou antes). As datas em ISO.
function urgenciaSto_(docIso, entregaIso, antecipada) {
  const dia = iso => iso ? Date.parse(iso + "T00:00:00Z") / 86400000 : null;
  const entrega = dia(entregaIso);
  let ref = dia(docIso);
  if (antecipada && antecipada.anteriorIso > entregaIso) {
    const q = dia(antecipada.quandoIso);
    if (ref === null || q > ref) ref = q;
  }
  if (entrega === null || ref === null) return "";
  const d = entrega - ref;
  return d <= 0 ? "Emergencial" : d === 1 ? "FastTrack" : "";
}

// Resolve a aba ME2W e as colunas que o portal escreve. As 5 colunas Smarthub
// sao criadas pelo Sync; se nao existirem, a aba nao passou por uma sincronizacao
// valida e escrever aqui produziria um layout que as formulas da Pagina
// Transferencia (VLOOKUP por indice fixo) nao enxergam.
function abrirMe2wParaEscrita() {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName("ME2W");
  if (!sheet) throw new Error("Aba ME2W não encontrada.");

  const range = sheet.getDataRange();
  const data = range.getValues();
  const display = range.getDisplayValues();
  const headers = data[0].map(h => String(h).trim());

  const colDoc = headers.indexOf("Purchasing Document");
  const colItem = headers.indexOf("Item");
  const colSched = headers.indexOf("Schedule Line");
  if (colDoc === -1 || colItem === -1 || colSched === -1) {
    throw new Error("Aba ME2W sem colunas-chave. Cabeçalho: " + headers.join(" | "));
  }

  const idxManuais = COLUNAS_MANUAIS.map(c => headers.indexOf(c));
  if (idxManuais.some(i => i === -1)) {
    const faltando = COLUNAS_MANUAIS.filter((c, k) => idxManuais[k] === -1);
    throw new Error("Aba ME2W sem as colunas Smarthub (" + faltando.join(", ") +
                    "). Rode a sincronização antes de confirmar.");
  }

  // Mesma normalizacao aplicada na Pagina Transferencia: as duas pontas da chave
  // precisam enxergar o documento do mesmo jeito, senao o Salvar nao acha a linha.
  const linhas = new Map();
  for (let i = 1; i < data.length; i++) {
    linhas.set(montarChave(lerNumeroDoc(data[i], display[i], colDoc),
                           lerNumeroDoc(data[i], display[i], colItem),
                           lerNumeroDoc(data[i], display[i], colSched)), i);
  }

  return {
    sheet: sheet, data: data, headers: headers, linhas: linhas, idxManuais: idxManuais,
    colSapData: headers.indexOf(COL_SAP_DATA),
    colSapQtd: headers.indexOf(COL_SAP_QTD),
    // Copia do rastreio na ME2W (RASTREIO_NA_ME2W, no Sync.gs). -1 enquanto a ME2W nao
    // passou por uma sincronizacao com as colunas — ai so o store recebe o firme.
    colFirmadoEm: headers.indexOf("Firmado em"),
    colFirmadoPor: headers.indexOf("Firmado por"),
    primeira: Math.min.apply(null, idxManuais),
    ultima: Math.max.apply(null, idxManuais)
  };
}

function escreverManuaisNaMe2w(ctx, i, manuais) {
  const largura = ctx.ultima - ctx.primeira + 1;
  const bloco = ctx.data[i].slice(ctx.primeira, ctx.ultima + 1);
  for (let k = 0; k < ctx.idxManuais.length; k++) bloco[ctx.idxManuais[k] - ctx.primeira] = manuais[k];
  ctx.sheet.getRange(i + 1, ctx.primeira + 1, 1, largura).setValues([bloco]);
}

// O firme na copia do rastreio da ME2W. Sem isto ela mostraria o firme anterior ate o
// proximo export novo do SAP, que e quando a sincronizacao reescreve a ME2W.
function escreverFirmeNaMe2w(ctx, i, agora, usuario) {
  if (ctx.colFirmadoEm === -1 || ctx.colFirmadoPor === -1) return;
  ctx.sheet.getRange(i + 1, ctx.colFirmadoEm + 1).setValue(agora);
  ctx.sheet.getRange(i + 1, ctx.colFirmadoPor + 1).setValue(usuario);
}

function saveConfirmation(doc, item, sched, dateVal, qtyVal, flagVal, causaVal) {
  const r = saveMultipleConfirmations([{
    doc: doc, item: item, sched: sched, dtVal: dateVal, qtVal: qtyVal,
    flagVal: flagVal, causaVal: causaVal
  }]);
  return r.ok === 1;
}

// Escreve nos dois lugares sob o mesmo lock do Sync: na ME2W (para o VLOOKUP da
// Pagina Transferencia enxergar agora) e no store (fonte da verdade, que
// sobrevive ao clearContents e ao sumico da ordem no export do SAP).
//
// O clique de confirmacao e o FIRME: carimba Firmado em/por no store, e o carimbo
// fica ate o proximo clique (o clearConfirmation nao o apaga).
function saveMultipleConfirmations(updatesArray) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error("As bases estão sendo sincronizadas neste momento. Aguarde alguns segundos e salve novamente.");
  }
  try {
    const ctx = abrirMe2wParaEscrita();
    const st = localizarLinhasStore();
    const usuario = Session.getActiveUser().getEmail() || "portal";
    const agora = new Date();
    const ok = [], falhas = [];

    updatesArray.forEach(u => {
      const rotulo = u.doc + "/" + u.item + "/" + u.sched;

      // Uma confirmacao sem data envenena o store de forma permanente: o Sync
      // passaria a restaura-la para sempre. Falhar alto e melhor que gravar isso.
      if (!u.dtVal) { falhas.push(rotulo + " (data vazia)"); return; }

      const i = ctx.linhas.get(montarChave(u.doc, u.item, u.sched));
      if (i === undefined) { falhas.push(rotulo + " (não encontrada na ME2W)"); return; }

      // A prioridade não é do confirmar: fica a manual que já estava; a automática congelada sai.
      const priAtual = ctx.data[i][ctx.idxManuais[COLUNAS_MANUAIS.indexOf("Prioridade Smarthub")]];
      const manuais = [u.flagVal, parseDataPortal(u.dtVal), u.qtVal,
                       prioridadeManual_(priAtual) ? priAtual : "", u.causaVal];
      escreverManuaisNaMe2w(ctx, i, manuais);
      escreverFirmeNaMe2w(ctx, i, agora, usuario);

      gravarConfirmacaoStore(st, u.doc, u.item, u.sched, manuais,
                             ctx.colSapData !== -1 ? ctx.data[i][ctx.colSapData] : "",
                             ctx.colSapQtd !== -1 ? ctx.data[i][ctx.colSapQtd] : "",
                             usuario, agora, true);
      ok.push(rotulo);
    });

    if (falhas.length > 0) console.warn("Confirmações não salvas: " + falhas.join(" | "));
    return { ok: ok.length, falhas: falhas };
  } finally {
    lock.releaseLock();
  }
}

function clearConfirmation(doc, item, sched) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error("As bases estão sendo sincronizadas neste momento. Aguarde alguns segundos e tente novamente.");
  }
  try {
    const ctx = abrirMe2wParaEscrita();
    const i = ctx.linhas.get(montarChave(doc, item, sched));
    if (i === undefined) return false;

    const vazios = COLUNAS_MANUAIS.map(() => "");
    escreverManuaisNaMe2w(ctx, i, vazios);

    // Limpar no store tambem: sem isso o proximo Sync restauraria a confirmacao.
    // O Firmado em/por fica — o firme tirado mantem a data ate um novo firme.
    gravarConfirmacaoStore(localizarLinhasStore(), doc, item, sched, vazios, "", "",
                           Session.getActiveUser().getEmail() || "portal", new Date(), false);
    return true;
  } finally {
    lock.releaseLock();
  }
}

// A lista suspensa do badge: grava a prioridade à mão (com a marca) ou, com "", volta
// para a automática. Só a coluna da prioridade, na ME2W e no store — não é um firme.
function salvarPrioridade(doc, item, sched, valor) {
  valor = String(valor == null ? "" : valor).trim();
  if (valor && PRIORIDADES.indexOf(valor) === -1) throw new Error("Prioridade inválida: " + valor);
  const gravado = valor ? valor + PRIORIDADE_MANUAL : "";
  const k = COLUNAS_MANUAIS.indexOf("Prioridade Smarthub");

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error("As bases estão sendo sincronizadas neste momento. Aguarde alguns segundos e tente novamente.");
  }
  try {
    const ctx = abrirMe2wParaEscrita();
    const chave = montarChave(doc, item, sched);
    const i = ctx.linhas.get(chave);
    if (i === undefined) throw new Error(doc + "/" + item + "/" + sched + " não encontrada na ME2W. Atualize o portal.");
    ctx.sheet.getRange(i + 1, ctx.idxManuais[k] + 1).setValue(gravado);

    // No store também: sem isso a próxima sincronização devolveria a prioridade anterior.
    const st = localizarLinhasStore();
    const linha = st.linhas.get(chave);
    if (linha) {
      st.aba.getRange(linha, ST_MANUAIS + k + 1).setValue(gravado);
    } else {
      const nova = novoRegistroStore_(chave, doc, item, sched, new Date()).valores;
      nova[ST_MANUAIS + k] = gravado;
      st.aba.getRange(st.proxima, 1, 1, STORE_HEADERS.length).setValues([nova]);
    }
    return true;
  } finally {
    lock.releaseLock();
  }
}

// O RASTREIO DA STO para a exportação Excel — as colunas de COLUNAS_RASTREIO do
// store. Chamado só no clique em Exportar: a abertura da tela não paga essa leitura.
//
// Devolve { chave: [7 valores, na ordem de COLUNAS_RASTREIO] } só para as chaves com
// algum dado. Tudo vai como texto: Date no payload é o que derruba o google.script.run
// quando a data é inválida. A chave é a do montarChave — o front monta a mesma.
function getRastreioSto() {
  const aba = obterAbaStore();
  const ultima = aba.getLastRow();
  if (ultima < 2) return {};
  const n = ultima - 1;

  // Duas leituras estreitas em vez da linha inteira: a chave e o bloco do rastreio.
  const chaves = aba.getRange(2, ST_CHAVE + 1, n, 1).getValues();
  const blocos = aba.getRange(2, ST_ENTROU + 1, n, COLUNAS_RASTREIO.length).getValues();

  const fuso = (typeof TIMEZONE !== 'undefined') ? TIMEZONE : 'America/Sao_Paulo';
  const quando = v => (v instanceof Date)
    ? (isNaN(v.getTime()) ? "" : formatCustomDate(v) + " " + Utilities.formatDate(v, fuso, "HH:mm"))
    : String(v == null ? "" : v).trim();
  const dia = v => (v instanceof Date)
    ? (isNaN(v.getTime()) ? "" : formatCustomDate(v))
    : String(v == null ? "" : v).trim();
  const qtd = v => (typeof v === "number") ? (isFinite(v) ? v : "") : String(v == null ? "" : v).trim();

  const saida = {};
  for (let i = 0; i < n; i++) {
    const chave = String(chaves[i][0]).trim();
    if (!chave) continue;
    const b = blocos[i];
    // Mesma ordem de COLUNAS_RASTREIO: Entrou | Firmado em | Firmado por |
    // Ult.Alt. Order Qty | Dt.Qnd.Alt.OrderQty | Ult.Alt. Deliver Date | Dt.Qnd.Alt.DD
    const linha = [quando(b[0]), quando(b[1]), String(b[2] == null ? "" : b[2]).trim(),
                   qtd(b[3]), quando(b[4]), dia(b[5]), quando(b[6])];
    if (linha.every(v => v === "")) continue;
    saida[chave] = linha;
  }
  return saida;
}

function calcBusinessDays(startDate, endDate) {
  let count = 0;
  let curDate = new Date(startDate.getTime());
  while (curDate <= endDate) {
    const dayOfWeek = curDate.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) count++;
    curDate.setDate(curDate.getDate() + 1);
  }
  return count;
}

function getOrCreateToken(userName) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(SHEET_TOKENS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_TOKENS);
    sheet.appendRow(["Usuario/Planta", "Token"]);
  }
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === userName) return data[i][1];
  }
  const newToken = Utilities.getUuid();
  sheet.appendRow([userName, newToken]);
  return newToken;
}
