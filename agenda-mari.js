/* =====================================================
   AGENDA E TAREFAS DA MARI (06/10/2026)

   Pedido do Eugênio: "aba TAREFAS pra anexar na agenda essas anotações…
   ABA agenda proativa… botar anotações e tarefas pessoais também… e isso
   ser sincronizado com a nuvem do Google Calendário da Mari".

   - DB.tarefas: tarefa (fazer), compromisso (tem hora marcada) e anotação
     (ideia solta, com ou sem dia). Área "trabalho" ou "pessoal". Pode
     repetir (todo dia / toda semana / todo mês) até uma data.
   - Aba Tarefas: atrasadas, hoje, amanhã, próximos dias, sem dia, anotações.
   - Agenda: o mês mostra os passeios E as tarefas (e os eventos do Google,
     se a ponte estiver ligada); o dia escolhido tem um "anotar" rápido.
   - Hoje (proativo): o que fazer agora — passeios, quem paga no dia,
     tarefas, pedidos do Personalize, aniversários, brindes para mandar.
   - GOOGLE AGENDA, três caminhos:
     1. um toque em "📅 Google" em qualquer tarefa ou passeio abre o Google
        Agenda dela já preenchido (sem configurar nada);
     2. a PONTE (um script que ela cola UMA vez na conta Google dela): o app
        manda sozinho tarefas e passeios reservados, com lembrete no celular,
        e mostra os compromissos pessoais do Google na agenda do app;
     3. com o app aberto, o aviso na tela na hora da tarefa.
   O endereço da ponte é PRIVADO (DB.privado, nunca nos Ajustes, que são
   públicos): quem tivesse o endereço escreveria na agenda dela.
   ===================================================== */
'use strict';

const AG_PAD = (n) => String(n).padStart(2, '0');
function agHoje() { const d = new Date(); return d.getFullYear() + '-' + AG_PAD(d.getMonth() + 1) + '-' + AG_PAD(d.getDate()); }
function agAgoraHM() { const d = new Date(); return AG_PAD(d.getHours()) + ':' + AG_PAD(d.getMinutes()); }
const AG_TIPOS = { tarefa: '✓ Tarefa', compromisso: '🕘 Compromisso', anotacao: '✎ Anotação' };
const AG_AREAS = { pro: 'Trabalho', pessoal: 'Pessoal' };
const AG_REP = { '': 'não repete', diario: 'todo dia', semanal: 'toda semana', mensal: 'todo mês' };
const agData = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? (typeof fmtDate === 'function' ? fmtDate(iso) : iso) : '';
const agDataCurta = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';

/* =====================================================
   OS DADOS
   ===================================================== */
const Tarefas = {
  all() { if (!Array.isArray(DB.tarefas)) DB.tarefas = []; return DB.tarefas; },
  get(id) { return this.all().find(x => x.id === id) || null; },
  add(c) {
    const x = Object.assign({ id: 'tf' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), tipo: 'tarefa', texto: '', nota: '', data: '', hora: '', horaFim: '',
      area: 'pro', prioridade: 'media', feita: false, feitas: {}, repete: '', ate: '', lembrar: 30, criado: new Date().toISOString() }, c || {});
    if (x.tipo === 'compromisso' && !x.hora) x.tipo = 'tarefa';
    if (!x.data) x.hora = '';
    this.all().push(x); save(); GCal.agendarEnvio(); return x;
  },
  update(id, c) {
    const x = this.get(id); if (!x) return null;
    Object.assign(x, c || {});
    if (!x.data) { x.hora = ''; x.horaFim = ''; }
    x.mudado = new Date().toISOString(); save(); GCal.agendarEnvio(); return x;
  },
  remove(id) {
    const x = this.get(id); if (!x) return false;
    DB.tarefas = this.all().filter(z => z.id !== id); save(); GCal.apagarDepois('tarefa:' + id); return true;
  },
  /* repetida: "feita" vale para o DIA (feitas[dia]); simples: o campo feita */
  feitaEm(x, dia) { return x.repete ? !!(x.feitas && x.feitas[dia]) : !!x.feita; },
  concluir(id, sim, dia) {
    const x = this.get(id); if (!x) return null;
    if (x.repete) { x.feitas = x.feitas || {}; if (sim) x.feitas[dia || x.data] = new Date().toISOString(); else delete x.feitas[dia || x.data]; }
    else { x.feita = !!sim; x.feitaEm = sim ? new Date().toISOString() : ''; }
    save(); GCal.agendarEnvio(); return x;
  },
  /* os dias em que uma tarefa aparece, entre de e ate (repetição inclusa) */
  dias(x, de, ate) {
    if (!x.data) return [];
    if (!x.repete) return x.data >= de && x.data <= ate ? [x.data] : [];
    const fim = x.ate && x.ate < ate ? x.ate : ate, out = [];
    let d = x.data, n = 0;
    while (d <= fim && n++ < 800) {
      if (d >= de) out.push(d);
      if (x.repete === 'diario') d = addDays(d, 1);
      else if (x.repete === 'semanal') d = addDays(d, 7);
      else { const [Y, M, D] = x.data.split('-').map(Number); const k = n; const dt = new Date(Y, M - 1 + k, 1); const ult = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
        d = dt.getFullYear() + '-' + AG_PAD(dt.getMonth() + 1) + '-' + AG_PAD(Math.min(D, ult)); }
    }
    return out;
  },
  /* as ocorrências de um dia, em ordem de hora */
  doDia(dia) {
    return this.all().filter(x => this.dias(x, dia, dia).length)
      .map(x => ({ x, dia, feita: this.feitaEm(x, dia) }))
      .sort((a, b) => (a.x.hora || '99').localeCompare(b.x.hora || '99'));
  },
  grupos(hoje) {
    hoje = hoje || agHoje();
    const amanha = addDays(hoje, 1), semana = addDays(hoje, 7);
    const G = { atrasadas: [], hoje: this.doDia(hoje), amanha: this.doDia(amanha), proximas: [], depois: [], semDia: [], anotacoes: [], feitas: [] };
    for (const x of this.all()) {
      if (!x.data) { (x.tipo === 'anotacao' ? G.anotacoes : (x.feita ? G.feitas : G.semDia)).push({ x, dia: '', feita: !!x.feita }); continue; }
      if (x.repete) {
        /* repetida atrasada = a última ocorrência antes de hoje que não foi feita */
        const antes = this.dias(x, addDays(hoje, -14), addDays(hoje, -1)).filter(d => !this.feitaEm(x, d));
        if (antes.length && x.tipo !== 'anotacao') G.atrasadas.push({ x, dia: antes[antes.length - 1], feita: false });
        const prox = this.dias(x, addDays(hoje, 2), semana)[0];
        if (prox) G.proximas.push({ x, dia: prox, feita: false });
        else { const depois = this.dias(x, addDays(semana, 1), addDays(hoje, 400))[0]; if (depois) G.depois.push({ x, dia: depois, feita: false }); }
        continue;
      }
      if (x.data < hoje) { if (x.feita) G.feitas.push({ x, dia: x.data, feita: true }); else if (x.tipo !== 'anotacao') G.atrasadas.push({ x, dia: x.data, feita: false }); }
      else if (x.data > amanha && x.data <= semana) G.proximas.push({ x, dia: x.data, feita: !!x.feita });
      else if (x.data > semana) G.depois.push({ x, dia: x.data, feita: !!x.feita });
    }
    const ordem = (a, b) => (a.dia + (a.x.hora || '99')).localeCompare(b.dia + (b.x.hora || '99'));
    for (const k of ['atrasadas', 'proximas', 'depois']) G[k].sort(ordem);
    G.feitas.sort((a, b) => String(b.x.feitaEm || '').localeCompare(String(a.x.feitaEm || ''))); G.feitas = G.feitas.slice(0, 20);
    return G;
  },
};

/* =====================================================
   GOOGLE AGENDA
   ===================================================== */
/* 1) um toque: o Google Agenda abre com o evento preenchido (sem configurar nada) */
function agGoogleLink(o) {
  const z = (iso, hm) => iso.replace(/-/g, '') + (hm ? 'T' + hm.replace(':', '') + '00' : '');
  let dates;
  if (o.hora) { const fim = o.horaFim || agSomaHora(o.hora, o.duracaoMin || 60); dates = z(o.data, o.hora) + '/' + z(o.data, fim); }
  else dates = z(o.data) + '/' + z(addDays(o.data, 1));
  const p = new URLSearchParams({ action: 'TEMPLATE', text: o.titulo, dates, details: o.descricao || '', ctz: 'Europe/Copenhagen' });
  if (o.local) p.set('location', o.local);
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}
function agSomaHora(hm, min) {
  const [h, m] = String(hm || '09:00').split(':').map(Number); const t = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + (isFinite(+min) ? +min : 60)));
  return AG_PAD(Math.floor(t / 60)) + ':' + AG_PAD(t % 60);
}
function agDuracaoMin(x) { const m = String((x && x.duration) || '').match(/(\d+)\s*h/); return m ? +m[1] * 60 : 120; }
function agEventoTarefa(x, dia) {
  const feita = !x.repete && x.feita;
  const fim = x.hora && x.horaFim && x.horaFim > x.hora ? x.horaFim : '';
  return { id: 'tarefa:' + x.id, titulo: (feita ? '✔ feito · ' : x.tipo === 'anotacao' ? '✎ ' : x.tipo === 'compromisso' ? '' : '☐ ') + x.texto, data: dia || x.data, hora: x.hora || '', horaFim: fim,
    descricao: [x.nota, 'Anotado no app Tour na Dinamarca.'].filter(Boolean).join('\n\n'), lembrete: x.hora && !feita ? (+x.lembrar || 30) : 0, repete: x.repete || '', ate: x.ate || '' };
}
function agEventoSaida(x, date, time, bs) {
  const pax = bs.reduce((s, b) => s + (+b.pax || 0), 0);
  const quem = bs.map(b => `${b.name} (${b.pax}p)${Bookings.due(b) > 0 ? ' · recebe no dia ' + eur(Bookings.due(b)) : ''}${b.whats ? ' · ' + b.whats : ''}`).join('\n');
  return { id: 'saida:' + x.id + ':' + date + ':' + time, titulo: `🧭 ${tl(resGrupo(x, bs).name)} · ${pax} pessoa${pax > 1 ? 's' : ''}`, data: date, hora: time,
    horaFim: agSomaHora(time, agDuracaoMin(x)), local: noIdioma(x.meeting) || '', descricao: quem + '\n\nReserva do app Tour na Dinamarca.', lembrete: 60 };
}

/* 2) a PONTE: um Apps Script na conta Google dela */
const GCal = {
  cfg() { DB.privado = DB.privado || {}; return DB.privado.gcal || {}; },
  grava(c) { DB.privado = DB.privado || {}; DB.privado.gcal = Object.assign({}, this.cfg(), c); save(); },
  ligada() { const c = this.cfg(); return !!(c.url && c.token && c.ligado !== false); },
  async chama(corpo, ms) {
    const c = this.cfg(); if (!c.url) throw new Error('Ponte com o Google não configurada');
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 25000);
    try {
      /* text/plain: sem "preflight" — o Google Apps Script não responde a OPTIONS */
      const r = await fetch(c.url, { method: 'POST', body: JSON.stringify(Object.assign({ token: c.token }, corpo)), signal: ac.signal, redirect: 'follow' });
      const j = await r.json().catch(() => null);
      if (!j) throw new Error('A ponte não respondeu certo (confira se publicou como "Qualquer pessoa")');
      if (j.erro) throw new Error(j.erro === 'token' ? 'O código do script não bate com o do app — copie o script de novo' : j.erro);
      return j;
    } catch (e) { throw new Error(e.name === 'AbortError' ? 'O Google demorou demais — tente de novo' : (e.message || 'sem internet')); }
    finally { clearTimeout(t); }
  },
  /* o que deveria estar no Google agora: tarefas com dia (de 7 dias atrás a 1 ano) e saídas com reserva */
  desejados() {
    const c = this.cfg(), hoje = agHoje(), de = addDays(hoje, -7), ate = addDays(hoje, 365), out = [];
    if (c.enviarTarefas !== false) for (const x of Tarefas.all()) {
      if (!x.data || (x.ate && x.ate < de) || (!x.repete && x.data < de)) continue;
      out.push(agEventoTarefa(x));
    }
    if (c.enviarPasseios !== false) {
      const grupos = {};
      for (const b of DB.bookings || []) {
        if (b.status === 'cancelled' || !b.date || b.date < de || b.date > ate) continue;
        const k = b.tourId + '|' + b.date + '|' + b.time; (grupos[k] = grupos[k] || []).push(b);
      }
      for (const k of Object.keys(grupos)) { const [tid, date, time] = k.split('|'); const x = Tours.get(tid); if (x) out.push(agEventoSaida(x, date, time, grupos[k])); }
    }
    return out;
  },
  _t: null,
  agendarEnvio() { if (!this.ligada()) return; clearTimeout(this._t); this._t = setTimeout(() => this.sincronizar().catch(() => {}), 2500); },
  /* o que ainda EXISTE no app (qualquer data): só isto fica no Google. O que só ficou velho (fora da
     janela de envio) não é apagado — antes, cada sincronia apagava do Google o histórico de mais de 7 dias */
  existentes() {
    const out = new Set();
    if (this.cfg().enviarTarefas !== false) for (const x of Tarefas.all()) if (x.data) out.add('tarefa:' + x.id);
    if (this.cfg().enviarPasseios !== false) for (const b of DB.bookings || []) if (b.status !== 'cancelled' && b.date) out.add('saida:' + b.tourId + ':' + b.date + ':' + b.time);
    return out;
  },
  /* manda o que mudou (sombra neste aparelho) e apaga do Google o que deixou de existir.
     forcar = reenvia tudo (sem esquecer o que precisa sair). Evento que o Google recusou volta na próxima. */
  async sincronizar(forcar) {
    if (!this.ligada()) return { ok: false, motivo: 'desligada' };
    const SOMBRA = IA_NS_AG + 'gcal_sombra';
    let sombra = {}; try { sombra = JSON.parse(localStorage.getItem(SOMBRA)) || {}; } catch (e) {}
    const quer = this.desejados(), existem = this.existentes(), salvar = [];
    for (const ev of quer) { const j = JSON.stringify(ev); if (forcar || sombra[ev.id] !== j) salvar.push(ev); }
    const apagar = [...new Set(Object.keys(sombra).filter(id => !existem.has(id)).concat(this.cfg().pendentesApagar || []))];
    if (!salvar.length && !apagar.length) return { ok: true, salvos: 0, apagados: 0 };
    const r = await this.chama({ acao: 'sincronizar', salvar, apagar }, 60000);
    const recusados = new Set((r.erros || []).map(e => e.id));
    for (const ev of salvar) if (!recusados.has(ev.id)) sombra[ev.id] = JSON.stringify(ev);
    for (const id of apagar) delete sombra[id];
    try { localStorage.setItem(SOMBRA, JSON.stringify(sombra)); } catch (e) {}
    this.grava({ ultimo: new Date().toISOString(), pendentesApagar: [] });
    return { ok: true, salvos: r.salvos ?? salvar.length, apagados: r.apagados ?? apagar.length, recusados: (r.erros || []).length };
  },
  apagarDepois(id) { if (!this.ligada()) return; const p = this.cfg().pendentesApagar || []; if (!p.includes(id)) this.grava({ pendentesApagar: p.concat([id]) }); this.agendarEnvio(); },
  /* os compromissos pessoais do Google (não os que o app mandou), guardados só neste aparelho */
  cacheChave() { return IA_NS_AG + 'gcal_eventos'; },
  eventosDoCache() { try { return JSON.parse(localStorage.getItem(this.cacheChave())) || {}; } catch (e) { return {}; } },
  async lerMes(mes) {
    if (!this.ligada() || this.cfg().lerEventos === false) return [];
    const [Y, M] = mes.split('-').map(Number), ult = new Date(Y, M, 0).getDate();
    const r = await this.chama({ acao: 'listar', de: mes + '-01', ate: mes + '-' + AG_PAD(ult) });
    const c = this.eventosDoCache(); c[mes] = { em: Date.now(), eventos: r.eventos || [] };
    try { localStorage.setItem(this.cacheChave(), JSON.stringify(c)); } catch (e) {}
    return c[mes].eventos;
  },
  /* "ate" (dia inteiro) é o ÚLTIMO dia, inclusive — a ponte manda assim (fim do Google − 12 h) */
  eventosDoDia(dia) { const c = this.eventosDoCache()[dia.slice(0, 7)]; return c ? (c.eventos || []).filter(e => e.data === dia || (e.ate && e.data <= dia && dia <= e.ate)) : []; },
};
const IA_NS_AG = (typeof DB_KEY !== 'undefined' ? String(DB_KEY).replace(/_db_v\d+$/, '') : 'guia') + '_';

/* o script que ela cola em script.google.com (o código secreto vai dentro) */
function agScriptPonte(token) {
  return `/* Ponte entre o app Tour na Dinamarca e o seu Google Agenda.
   Cole tudo isto em script.google.com, salve e publique como
   "App da Web" (executar como: você; acesso: qualquer pessoa). */
const TOKEN = '${token}';

function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (x) {}
  if (p.token !== TOKEN) return saida({ erro: 'token' });
  const cal = CalendarApp.getDefaultCalendar();
  TZ = cal.getTimeZone() || Session.getScriptTimeZone();
  const props = PropertiesService.getScriptProperties();
  if (p.acao === 'teste') return saida({ ok: true, calendario: cal.getName(), fuso: TZ });
  if (p.acao === 'listar') {
    const meus = new Set(Object.values(props.getProperties()));
    const evs = cal.getEvents(inicioDoDia(p.de), fimDoDia(p.ate)).filter(ev => !meus.has(ev.getId()));
    return saida({ ok: true, eventos: evs.slice(0, 300).map(ev => ({
      titulo: ev.getTitle(), data: ev.isAllDayEvent() ? isoDia(ev.getAllDayStartDate()) : iso(ev.getStartTime()), ate: ev.isAllDayEvent() ? isoDia(new Date(ev.getAllDayEndDate().getTime() - 43200000)) : '',
      hora: ev.isAllDayEvent() ? '' : hm(ev.getStartTime()), horaFim: ev.isAllDayEvent() ? '' : hm(ev.getEndTime()), local: ev.getLocation() })) });
  }
  if (p.acao === 'sincronizar') {
    let salvos = 0, apagados = 0;
    for (const id of p.apagar || []) {
      const eid = props.getProperty(id);
      if (eid) { try { const s = cal.getEventSeriesById(eid); if (s) s.deleteEventSeries(); } catch (x) { try { const ev = cal.getEventById(eid); if (ev) ev.deleteEvent(); } catch (y) {} } props.deleteProperty(id); apagados++; }
    }
    const erros = [];
    for (const o of p.salvar || []) {
      try {
        const eid = props.getProperty(o.id);
        if (eid) { try { const s = cal.getEventSeriesById(eid); if (s) s.deleteEventSeries(); } catch (x) {} }
        const op = { description: o.descricao || '', location: o.local || '' };
        let ev;
        const regra = o.repete ? repeticao(o) : null;
        if (o.hora) {
          const ini = quando(o.data, o.hora);
          let fim = quando(o.data, o.horaFim || mais(o.hora, 60));
          if (fim <= ini) fim = new Date(ini.getTime() + 3600000);
          ev = regra ? cal.createEventSeries(o.titulo, ini, fim, regra, op) : cal.createEvent(o.titulo, ini, fim, op);
        } else {
          ev = regra ? cal.createAllDayEventSeries(o.titulo, dia(o.data), regra, op) : cal.createAllDayEvent(o.titulo, dia(o.data), op);
        }
        if (o.lembrete) { try { ev.removeAllReminders(); ev.addPopupReminder(o.lembrete); } catch (x) {} }
        props.setProperty(o.id, ev.getId());
        salvos++;
      } catch (x) { erros.push({ id: o.id, erro: String(x && x.message || x) }); }
    }
    return saida({ ok: true, salvos, apagados, erros });
  }
  return saida({ erro: 'ação desconhecida' });
}
function repeticao(o) {
  let r = CalendarApp.newRecurrence();
  let regra = o.repete === 'diario' ? r.addDailyRule() : o.repete === 'semanal' ? r.addWeeklyRule() : r.addMonthlyRule();
  if (o.ate) regra = regra.until(fimDoDia(o.ate));
  return regra;
}
/* as horas são as de Copenhague (o fuso da SUA agenda), seja qual for o fuso deste projeto */
let TZ = 'Europe/Copenhagen';
function dia(s) { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d, 12, 0); }   /* meio-dia: o dia certo em qualquer fuso */
function inicioDoDia(s) { return Utilities.parseDate(s + ' 00:00', TZ, 'yyyy-MM-dd HH:mm'); }
function fimDoDia(s) { return Utilities.parseDate(s + ' 23:59', TZ, 'yyyy-MM-dd HH:mm'); }
function quando(s, h) { const [hh, mm] = h.split(':').map(Number); return Utilities.parseDate(s + ' ' + ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2), TZ, 'yyyy-MM-dd HH:mm'); }
function mais(h, min) { const [hh, mm] = h.split(':').map(Number); const t = Math.min(1439, hh * 60 + mm + min); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
function iso(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function hm(d) { return Utilities.formatDate(d, TZ, 'HH:mm'); }
function isoDia(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }   /* dia inteiro: o Google entrega no fuso do projeto */
function saida(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
`;
}

/* 3) com o app aberto: o aviso na hora (e uma vez só por tarefa e dia) */
const AG_AVISADOS = IA_NS_AG + 'ag_avisados';
function agVigia() {
  const hoje = agHoje(), agora = agAgoraHM();
  let vistos = {}; try { vistos = JSON.parse(sessionStorage.getItem(AG_AVISADOS)) || {}; } catch (e) {}
  for (const o of Tarefas.doDia(hoje)) {
    if (o.feita || !o.x.hora) continue;
    const antes = agSomaHora(o.x.hora, -(+o.x.lembrar || 30));
    if (agora >= antes && agora <= o.x.hora && !vistos[o.x.id + hoje]) {
      vistos[o.x.id + hoje] = 1;
      const txt = `${o.x.hora} · ${o.x.texto}`;
      if (typeof toast === 'function') toast('⏰ ' + txt);
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Tour na Dinamarca', { body: txt, icon: 'icon-192.png' }); } catch (e) {}
    }
  }
  try { sessionStorage.setItem(AG_AVISADOS, JSON.stringify(vistos)); } catch (e) {}
}
setInterval(() => { try { if (location.hash.startsWith('#/adm')) agVigia(); } catch (e) {} }, 60000);

/* =====================================================
   AS TELAS
   ===================================================== */
function agCss() {
  if (document.getElementById('agCss')) return;
  const s = document.createElement('style'); s.id = 'agCss';
  s.textContent = `
  /* o anotar curto (22/10): o que é + Anotar; dia · hora · importante; o resto em "Mais opções" */
  .tfAdd2 [hidden]{display:none!important}
  .tfAdd2 .tfL1{display:flex;gap:8px;align-items:stretch}
  .tfAdd2 .tfL1 input{flex:1;min-width:0;min-height:46px;padding:0 14px;border:1px solid var(--line-2,var(--line));border-radius:12px;background:var(--surface);color:var(--ink);font:500 15px/1.3 var(--f-ui)}
  .tfAdd2 .tfL1 input:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:transparent}
  .tfAdd2 .tfL1 .cta{flex:none;min-height:46px;border-radius:12px}
  .tfAdd2 .tfL2,.tfAdd2 .tfL3{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px}
  .tfAdd2 .tfC{display:inline-flex;align-items:center;gap:4px;min-height:40px;padding:0 4px 0 12px;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--ink-3);font:700 11px/1 var(--f-ui);letter-spacing:.04em;text-transform:uppercase;cursor:pointer}
  .tfAdd2 .tfC input,.tfAdd2 .tfC select{border:0;background:transparent;min-height:38px;padding:0 8px 0 2px;color:var(--ink);font:500 14px/1 var(--f-ui);letter-spacing:0;text-transform:none;max-width:150px}
  .tfAdd2 .tfC:focus-within{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
  .tfAdd2 .tfTg{padding:0 13px;gap:7px;color:var(--ink-2)}
  .tfAdd2 .tfTg input{width:16px;height:16px;min-height:0;padding:0;accent-color:var(--danger)}
  .tfAdd2 .tfTg:has(input:checked){background:var(--danger-wash);border-color:var(--danger);color:var(--danger)}
  .tfAdd2 .tfMais{min-height:40px;padding:0 10px;border:0;background:transparent;color:var(--ink-2);font:600 13px/1 var(--f-ui);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
  .tfAdd2 .tfL3 textarea{flex-basis:100%;min-height:64px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);font:inherit;resize:vertical}
  /* a Agenda: cabeçalho com as duas vistas */
  .agHead{align-items:center}
  .agSeg{display:inline-flex;gap:3px;padding:4px;border-radius:999px;background:var(--surface-2)}
  .agSeg a{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:0 16px;border-radius:999px;color:var(--ink-2);font:600 14px/1 var(--f-ui);text-decoration:none}
  .agSeg a svg{width:17px;height:17px}
  .agSeg a.on{background:var(--surface);color:var(--ink);box-shadow:var(--sh-1)}
  .agSeg a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .agBadge{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--ink);color:var(--paper);font:700 11px/1 var(--f-ui)}
  .agBadge.bad{background:var(--danger);color:#fff}
  .agMesNav{display:flex;align-items:center;gap:6px;margin-bottom:6px}
  .agMes{flex:1;text-align:center;font:700 17px/1.2 var(--f-display);text-transform:capitalize}
  .agSeta{width:40px;height:40px;flex:none;border:0;border-radius:50%;display:grid;place-items:center;background:var(--surface-2);color:var(--ink);cursor:pointer}
  .agSeta svg{width:18px;height:18px}
  .agSeta:hover{background:var(--accent-wash)}
  .agDiaT{display:flex;flex-direction:column;gap:3px}
  .agRel{font:700 10.5px/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
  .agDiaT h2{margin:0;font:700 19px/1.25 var(--f-display)}
  .agDiaRes{margin:4px 0 0;color:var(--ink-3);font-size:13px}
  .agLinhas{margin-top:8px}
  .agLinhas .deprow{display:block;padding:12px 0;border-top:1px solid var(--line)}
  .agLinhas > :first-child{border-top:0}
  .agLinhas .deprow .tfK{margin-bottom:5px}
  .agLinhas .deprow .paxlist{align-items:center}
  .agLinhas .deprow .pill{margin-left:0}
  .agLinhas .tf{border-bottom:0;border-top:1px solid var(--line)}
  .agVazio{padding:14px 0 6px}
  .agAdd{margin-top:12px;padding-top:4px;border-top:1px dashed var(--line)}
  .ck.ckG{border-color:#4285F4;color:#4285F4;font-size:12px}
  .ck.ckNota{border-style:dashed;color:var(--ink-3)}
  .agLista{max-width:820px}
  .agFiltro{display:flex;gap:6px;flex-wrap:wrap;margin-top:16px}
  .agFiltro button{min-height:36px;padding:0 14px;border:0;border-radius:999px;background:var(--surface-2);color:var(--ink-2);font:600 13px/1 var(--f-ui);cursor:pointer}
  .agFiltro button.on{background:var(--ink);color:var(--paper)}
  .agFeitas{margin-top:12px;border-top:1px solid var(--line)}
  .agFeitas > summary{cursor:pointer;padding:12px 0 6px;color:var(--ink-3);font:700 11px/1 var(--f-ui);letter-spacing:.12em;text-transform:uppercase}
  .agGoo{margin-top:18px}
  .agGoo > summary{list-style:none;display:flex;align-items:center;gap:10px;min-height:54px;padding:0 18px;border-radius:16px;background:var(--surface);box-shadow:var(--sh-1);cursor:pointer}
  .agGoo > summary::-webkit-details-marker{display:none}
  .agGoo > summary svg{width:18px;height:18px;color:var(--ink-2);flex:none}
  .agGoo > summary .agGooV{margin-left:auto;color:var(--ink-2);font:600 13px/1 var(--f-ui);text-decoration:underline;text-underline-offset:3px}
  .agGoo[open] > summary .agGooV{visibility:hidden}
  .agGoo #gcCard{margin-top:10px}
  .agGoo #gcCard > h3{display:none}
  .agModal{max-width:620px;width:100%;max-height:90vh;overflow:auto}
  .agModalT{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
  .agModalT h3{margin:0}
  .agModalP{display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;margin-top:16px;padding-top:12px;border-top:1px solid var(--line)}
  .agModalP .del{margin-left:auto}
  @media(max-width:620px){.agHead{gap:10px}.agSeg{width:100%}.agSeg a{flex:1;justify-content:center}}
  .tfGrupo{margin:14px 0 4px;font:700 11px/1 var(--f-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3)}
  .tfGrupo.bad{color:var(--danger)}
  .tf{display:flex;gap:10px;align-items:flex-start;padding:10px 4px;border-bottom:1px solid var(--line)}
  .tf:last-child{border-bottom:0}
  .tf .ck{width:26px;height:26px;flex:none;border-radius:8px;border:2px solid var(--line-2);background:var(--surface);display:grid;place-items:center;cursor:pointer;color:transparent;font-weight:800}
  .tf .ck.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
  .tf.feita .tx b{text-decoration:line-through;opacity:.55}
  .tf .tx{flex:1;min-width:0}
  .tf .tx b{display:block;font-weight:600}
  .tf .tx small{display:block;color:var(--ink-3);font-size:12.5px;margin-top:2px}
  .tf .tx .nota{white-space:pre-wrap;color:var(--ink-2);font-size:13px;margin-top:4px}
  .tf .acs{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
  .tf2 .tx b{line-height:1.3}
  .tfMeta{display:flex;flex-wrap:wrap;align-items:center;gap:5px 8px;margin-top:4px;color:var(--ink-3);font-size:12.5px}
  .tfMeta .tag{margin:0}
  .tfQ{display:inline-flex;align-items:center;gap:4px}.tfQ svg{width:13px;height:13px}
  .tfK{display:inline-flex;align-items:center;gap:5px;font:700 10.5px/1 var(--f-ui);letter-spacing:.06em;text-transform:uppercase;padding:4px 8px;border-radius:999px;background:var(--surface-2);color:var(--ink-2)}
  .tfK i{width:8px;height:8px;border-radius:50%;background:#F2C230;display:inline-block}
  .tfK svg{width:14px;height:14px}
  .tfK.tour{background:var(--highlight-wash);color:var(--highlight-text)}
  .tfK.pessoal{background:var(--ag-pes-wash);color:var(--ag-pes-text)}
  .tfAdd2 .tfPes svg{width:16px;height:16px;flex:none}
  .tfAdd2 .tfPes input{accent-color:#8B5CD6}
  .tfAdd2 .tfPes:has(input:checked){background:var(--ag-pes-wash);border-color:#9B6BDF;color:var(--ag-pes-text)}
  :root{--ag-pes-wash:#F1EAFC;--ag-pes-text:#5B32A6}
  @media (prefers-color-scheme: dark){:root:not([data-theme="light"]):not([data-theme="dark"]){--ag-pes-wash:#2A2140;--ag-pes-text:#CDB4F6}}
  :root[data-theme="dark"]{--ag-pes-wash:#2A2140;--ag-pes-text:#CDB4F6}
  .tf2 .nota{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .tfAcs{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  .tfB{display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:0 11px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--ink-2);font:600 12px/1 var(--f-ui);cursor:pointer;text-decoration:none}
  .tfB:hover{background:var(--surface-2);color:var(--ink)}
  .tfB svg{width:14px;height:14px;flex:none}
  .tfB.del{color:var(--danger)}.tfB.del:hover{border-color:var(--danger);background:var(--danger-wash);color:var(--danger)}
  .tf2 > .tx{display:block;text-align:left;background:none;border:0;padding:2px 0;margin:0;font:inherit;color:inherit;cursor:pointer;border-radius:8px}
  .tf2 > .tx:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
  .tf2 .tfMeta{display:flex}
  .tf2 .nota{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;color:var(--ink-2);font-size:13px;margin-top:4px}
  .tfEd{width:40px;height:40px;flex:none;border:0;border-radius:50%;display:grid;place-items:center;background:transparent;color:var(--ink-3);cursor:pointer;margin:-6px -4px 0 0}
  .tfEd:hover{background:var(--surface-2);color:var(--ink)}
  .tfEd svg{width:17px;height:17px}
  .agmk{display:flex;flex-wrap:wrap;gap:2px 3px;align-items:center;justify-content:center;min-height:13px;margin-top:3px}
  .agmk .mk-n{font:700 9.5px/1 var(--f-ui);margin-left:-2px;color:var(--ink-2)}
  .agc.on .agmk .mk-n{color:var(--accent-ink)}
  .agmk .mk-t{width:7px;height:7px;border-radius:50%;background:#F2C230;box-shadow:0 0 0 1px rgba(0,0,0,.12)}
  .agmk .mk-f{width:7px;height:7px;border-radius:2px;background:#5B8DEF}
  .agmk .mk-g{width:7px;height:7px;border-radius:50%;border:1.5px solid #4285F4}
  .agmk svg{width:13px;height:13px;color:var(--ink)}
  .agc.on .agmk svg{color:var(--accent-ink)}
  .agLeg{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}
  .agLeg span{display:inline-flex;align-items:center;gap:5px}
  .agLeg svg{width:14px;height:14px}
  .agDiaAdd > summary{list-style:none}.agDiaAdd > summary::-webkit-details-marker{display:none}
  .tf .acs a,.tf .acs button{min-height:34px;padding:0 9px;font-size:12.5px}
  .tag{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:var(--surface-2);color:var(--ink-2);margin-right:4px}
  .tag.pessoal{background:var(--highlight-wash);color:var(--highlight-text)}
  .tag.alta{background:var(--danger-wash);color:var(--danger)}
  .tag.g{background:#E8F0FE;color:#1A56C4}
  .agc .agtf{position:absolute;right:5px;top:5px;width:7px;height:7px;border-radius:2px;background:var(--highlight)}
  .agc .aggo{position:absolute;left:5px;top:5px;width:7px;height:7px;border-radius:50%;background:#4285F4}
  .agc{position:relative}
  .hj-sec h3{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .hj-sec h3 small{font-weight:500;color:var(--ink-3);font-size:12.5px}
  .hj-item{display:flex;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line)}
  .hj-item:last-child{border-bottom:0}
  .hj-item .tx{flex:1;min-width:0}.hj-item .tx b{display:block}.hj-item .tx small{color:var(--ink-3)}
  .hj-item .hr{font-family:var(--f-mono);font-weight:700;min-width:48px}
  .hj-grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px}
  .gcCod{width:100%;min-height:160px;font:12px/1.4 var(--f-mono);padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);color:var(--ink)}
  .gcPassos{margin:8px 0 12px 18px;line-height:1.6}
  .gcPassos li{margin-bottom:4px}
  `;
  document.head.appendChild(s);
}

/* uma linha de tarefa (lista, agenda e Hoje usam a mesma) */
/* ícones de traço (sem emoji nos botões) */
const AG_IC = {
  carro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 16.5V11l1.8-4.2A2 2 0 0 1 8.6 5.5h6.8a2 2 0 0 1 1.8 1.3L19 11v5.5M5 11h14M5 16.5h14v1.8a.7.7 0 0 1-.7.7h-1.6a.7.7 0 0 1-.7-.7v-1.8M7 16.5v1.8a.7.7 0 0 1-.7.7H5.7a.7.7 0 0 1-.7-.7v-1.8"/><circle cx="8" cy="13.6" r=".9" fill="currentColor"/><circle cx="16" cy="13.6" r=".9" fill="currentColor"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  lapis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  lixo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  /* 11/11: a Mari pediu um sinal para cada coisa — malinha = tour com turista, casinha = pessoal */
  mala: '<svg class="icMala" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="7.5" width="16" height="12" rx="2.2" fill="#F2C230"/><path d="M9 7.5V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6v1.9M9 7.5v12M15 7.5v12"/></svg>',
  casa: '<svg class="icCasa" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" fill="#B08CEB"/><path d="M10 20.5V15h4v5.5"/></svg>',
  relogio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
};
/* Ela também anota tour e transfer como tarefa ("Tour com Bruna Letícia", "Transfer de chegada"):
   na agenda, o que é tour ganha a malinha e o que é transfer, o carrinho (pedido de 22/10).
   11/11: "marquei que vão limpar o tapete lá de casa e tá a mesma cor do tour" — o que é
   pessoal (Área = Pessoal) ganha a casinha lilás e vem antes de tudo. */
function agMarcaTarefa(x) {
  if (!x) return 'tarefa';
  if (x.area === 'pessoal') return 'pessoal';
  if (x.tipo === 'anotacao') return 'tarefa';
  const s = String((x.texto || '') + ' ' + (x.nota || '')).toLowerCase();
  if (/\btransfers?\b|traslado|receptivo|aeroporto|airport|\bbuscar no hotel\b/.test(s)) return 'transfer';
  if (/\btours?\b|\bpasseios?\b|walking|city ?tour|\bguiar\b/.test(s)) return 'tour';
  return 'tarefa';
}
const AG_MARCA_NOME = { tour: 'Tour', transfer: 'Transfer', pessoal: 'Pessoal' };
const AG_MARCA_IC = (m) => m === 'transfer' ? AG_IC.carro : m === 'pessoal' ? AG_IC.casa : AG_IC.mala;
/* palavras da vida dela: ao anotar algo NOVO, o "Pessoal" já vem marcado (ela vê e pode desmarcar) */
const AG_PALAVRAS_PESSOAIS = /(^|[\s,.;:!?(])(casa|m[eé]dic[oa]|dentista|consulta|exame|escola|anivers[aá]rio|academia|cabeleireir[oa]|manicure|faxina|limpeza|limpar|tapete|mercado|supermercado|farm[aá]cia|filh[oa]s?|marido|fam[ií]lia|pessoal|banco|correio)(?=$|[\s,.;:!?)])/i;
function agPareceePessoal(texto) { const s = String(texto || ''); return AG_PALAVRAS_PESSOAIS.test(s) && agMarcaTarefa({ texto: s }) === 'tarefa'; }
/* os sinais de um dia: malinha (com o número, se mais de um tour), carrinho, casinha, quadradinho azul, anel do Google */
function agMarcas(nTour, nTransfer, nPessoal, nTarefa, nG, nOutro) {
  return `${nTour ? AG_IC.mala + (nTour > 1 ? `<small class="mk-n">${nTour}</small>` : '') : ''}${nTransfer ? AG_IC.carro : ''}${nPessoal ? AG_IC.casa : ''}${nTarefa ? '<i class="mk-f"></i>' : ''}${nG ? '<i class="mk-g"></i>' : ''}${nOutro ? '<i class="mk-o"></i>' : ''}`;
}
function agLinhaTarefa(o, opts) {
  const x = o.x, dia = o.dia, semDia = opts && opts.semDia;
  const quando = [dia && !semDia ? (dia === agHoje() ? 'hoje' : dia === addDays(agHoje(), 1) ? 'amanhã' : agData(dia)) : '', x.hora ? x.hora + (x.horaFim ? '–' + x.horaFim : '') : '', x.repete ? AG_REP[x.repete] + (x.ate ? ' até ' + agDataCurta(x.ate) : '') : ''].filter(Boolean).join(' · ');
  const marca = agMarcaTarefa(x);
  const tags = `${AG_MARCA_NOME[marca] ? `<span class="tfK ${marca}">${AG_MARCA_IC(marca)}${AG_MARCA_NOME[marca]}</span>` : x.tipo !== 'tarefa' ? `<span class="tag">${x.tipo === 'anotacao' ? 'Anotação' : 'Compromisso'}</span>` : ''}${x.prioridade === 'alta' ? '<span class="tag alta">Importante</span>' : ''}`;
  /* a linha é limpa: marcar, ler e (no lápis ou tocando no texto) abrir. Apagar e "pôr no Google" moram dentro do Editar (22/10) */
  return `<div class="tf tf2 ${o.feita ? 'feita' : ''}" data-tf="${esc(x.id)}" data-dia="${esc(dia || '')}">
    ${x.tipo === 'anotacao' ? '<span class="ck ckNota" aria-hidden="true">✎</span>' : `<button type="button" class="ck ${o.feita ? 'on' : ''}" data-ck aria-label="${o.feita ? 'Desmarcar' : 'Marcar como feita'}">✓</button>`}
    <button type="button" class="tx" data-ed><b>${esc(x.texto)}</b>${tags || quando ? `<span class="tfMeta">${tags}${quando ? `<span class="tfQ">${x.hora ? AG_IC.relogio : ''}${esc(quando)}</span>` : ''}</span>` : ''}${x.nota && !(opts && opts.semNota) ? `<span class="nota">${esc(x.nota)}</span>` : ''}</button>
    <button type="button" class="tfEd" data-ed aria-label="Editar: ${esc(x.texto)}" title="Editar">${AG_IC.lapis}</button>
  </div>`;
}
function agLigaLinhas(root, redesenha) {
  if (!root) return;
  root.querySelectorAll('.tf[data-tf]').forEach(el => {
    const id = el.dataset.tf, dia = el.dataset.dia;
    const ck = el.querySelector('[data-ck]');
    if (ck) ck.onclick = () => { const x = Tarefas.get(id); if (!x) return; Tarefas.concluir(id, !Tarefas.feitaEm(x, dia || x.data), dia || x.data); redesenha(); };
    el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => agEditar(id, redesenha, dia));
  });
}

/* o formulário de anotar (o mesmo para novo e editar), curto (22/10: "deixar menos poluído"):
   1ª linha o que é + Anotar; 2ª linha dia, hora e importante; o resto (até que horas, repetir,
   tipo, área, detalhes) fica em "Mais opções" — aberto sozinho quando a tarefa já usa alguma delas.
   semDia: no painel do dia o dia já está escolhido (vai escondido). */
function agFormHtml(x, diaPadrao, opts) {
  const novo = !x;
  x = x || { tipo: 'tarefa', texto: '', nota: '', data: diaPadrao || '', hora: '', horaFim: '', area: 'pro', prioridade: 'media', repete: '', ate: '', lembrar: 30 };
  const op = (obj, v) => Object.entries(obj).map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');
  const aberto = !!(x.horaFim || x.repete || x.nota || (x.tipo && x.tipo !== 'tarefa'));
  const semDia = opts && opts.semDia;
  return `<div class="tfAdd tfAdd2">
    <div class="tfL1">
      <input type="text" id="tfTexto" maxlength="200" autocomplete="off" aria-label="O que é" placeholder="${novo ? 'O que você quer anotar?' : 'O que é'}" value="${esc(x.texto)}">
      <button type="button" class="cta sm" id="tfOk">${x.id ? 'Salvar' : 'Anotar'}</button>
    </div>
    <div class="tfL2">
      ${semDia ? `<input type="hidden" id="tfData" value="${esc(x.data)}">` : `<label class="tfC"><span>Dia</span><input type="date" id="tfData" value="${esc(x.data)}"></label>`}
      <label class="tfC"><span>Hora</span><input type="time" id="tfHora" value="${esc(x.hora)}"></label>
      <label class="tfC tfTg tfPes" title="Coisa sua, fora do trabalho — aparece com a casinha"><input type="checkbox" id="tfPessoal" ${x.area === 'pessoal' ? 'checked' : ''}>${AG_IC.casa}<span>Pessoal</span></label>
      <label class="tfC tfTg"><input type="checkbox" id="tfAlta" ${x.prioridade === 'alta' ? 'checked' : ''}><span>Importante</span></label>
      <button type="button" class="tfMais" aria-expanded="${aberto}">${aberto ? 'Menos opções' : 'Mais opções'}</button>
    </div>
    <div class="tfL3" ${aberto ? '' : 'hidden'}>
      <label class="tfC"><span>Até</span><input type="time" id="tfFim" value="${esc(x.horaFim || '')}"></label>
      <label class="tfC"><span>Repetir</span><select id="tfRep">${op(AG_REP, x.repete || '')}</select></label>
      <label class="tfC" ${x.repete ? '' : 'hidden'}><span>até o dia</span><input type="date" id="tfAte" value="${esc(x.ate || '')}"></label>
      <label class="tfC"><span>Tipo</span><select id="tfTipo">${op({ tarefa: 'Tarefa', compromisso: 'Compromisso', anotacao: 'Anotação (sem ✓)' }, x.tipo)}</select></label>
      <textarea id="tfNota" aria-label="Detalhes" placeholder="Detalhes (opcional): o endereço, o que levar…">${esc(x.nota || '')}</textarea>
    </div>
  </div>`;
}
function agLeForm(root) {
  const q = (s) => root.querySelector(s);
  const texto = q('#tfTexto').value.trim();
  if (!texto) { toast('Escreva o que é'); q('#tfTexto').focus(); return null; }
  const data = q('#tfData').value, hora = data ? q('#tfHora').value : '';
  let tipo = q('#tfTipo').value; if (tipo === 'compromisso' && !hora) tipo = 'tarefa';
  let horaFim = hora ? q('#tfFim').value : '';
  if (horaFim && horaFim <= hora) { toast('O "até" é antes do começo — deixei sem hora de fim'); horaFim = ''; }
  return { texto, nota: q('#tfNota').value.trim(), tipo, area: q('#tfPessoal').checked ? 'pessoal' : 'pro', data, hora, horaFim,
    repete: data ? q('#tfRep').value : '', ate: data && q('#tfRep').value ? q('#tfAte').value : '', prioridade: q('#tfAlta').checked ? 'alta' : 'media' };
}
function agLigaForm(root, aoSalvar, id) {
  if (!root || !root.querySelector('#tfTexto')) return;
  const rep = root.querySelector('#tfRep'), ate = root.querySelector('#tfAte');
  rep.onchange = () => { (ate.closest('.tfC') || ate).hidden = !rep.value; };
  const mais = root.querySelector('.tfMais'), l3 = root.querySelector('.tfL3');
  if (mais && l3) mais.onclick = () => { const abre = l3.hidden; l3.hidden = !abre; mais.setAttribute('aria-expanded', String(abre)); mais.textContent = abre ? 'Menos opções' : 'Mais opções'; };
  const vai = () => { const c = agLeForm(root); if (!c) return; if (id) Tarefas.update(id, c); else Tarefas.add(c); toast(id ? 'Salvo' : (c.tipo === 'anotacao' ? 'Anotado' : c.data ? 'Anotado na agenda' : 'Anotado na lista')); aoSalvar(); };
  root.querySelector('#tfOk').onclick = vai;
  /* anotação nova com cara de coisa pessoal ("limpar o tapete lá de casa"): já marca Pessoal, até ela mexer no botão */
  const pes = root.querySelector('#tfPessoal'), txt = root.querySelector('#tfTexto');
  if (pes && !id) { pes.onchange = () => { pes.dataset.mexeu = '1'; }; txt.oninput = () => { if (!pes.dataset.mexeu) pes.checked = agPareceePessoal(txt.value); }; }
  root.querySelector('#tfTexto').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); vai(); } };
}
function agEditar(id, redesenha, dia) {
  const x = Tarefas.get(id); if (!x) return;
  agCss();
  const gl = (dia || x.data) && !GCal.ligada() ? agGoogleLink(agEventoTarefa(x, dia || x.data)) : '';
  const fundo = document.createElement('div'); fundo.className = 'modalbg';
  fundo.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:900;display:grid;place-items:center;padding:16px';
  fundo.innerHTML = `<div class="card agModal" role="dialog" aria-modal="true" aria-label="Editar">
    <div class="agModalT"><h3>Editar</h3><button type="button" class="mini" id="tfFecha">Fechar</button></div>
    ${agFormHtml(x)}
    <div class="agModalP">
      ${gl ? `<a class="tfB" target="_blank" rel="noopener" href="${esc(gl)}">${AG_IC.cal}Pôr no Google Agenda</a>` : ''}
      <button type="button" class="tfB del" id="tfApaga">${AG_IC.lixo}Apagar</button>
    </div></div>`;
  document.body.appendChild(fundo);
  const fecha = () => { fundo.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape') fecha(); };
  document.addEventListener('keydown', esc_);
  fundo.onclick = (e) => { if (e.target === fundo) fecha(); };
  fundo.querySelector('#tfFecha').onclick = fecha;
  fundo.querySelector('#tfApaga').onclick = () => { if (!confirm(`Apagar "${x.texto}"?`)) return; Tarefas.remove(id); toast('Apagada'); fecha(); redesenha(); };
  agLigaForm(fundo, () => { fecha(); redesenha(); }, id);
  fundo.querySelector('#tfTexto').focus();
}

/* =====================================================
   AGENDA — UMA aba só, com duas vistas (22/10/2026)

   Pedido do Eugênio: "inserir tarefas dentro de agenda… tá meio redundante…
   deixar menos poluído, claro e intuitivo". Antes eram duas abas no menu
   (Agenda e Tarefas) mostrando as mesmas tarefas.
   - Calendário (#/adm/agenda): o mês e, ao lado, O DIA — tours, transfers,
     tarefas e o Google numa lista só, pela hora; embaixo, o "anotar" curto.
   - Tarefas (#/adm/tarefas): a lista de fazer (atrasadas, hoje, amanhã…),
     com o mesmo "anotar" em cima e as feitas guardadas numa gaveta.
   - O Google Agenda vira uma linha no pé (abre quando ela quer mexer).
   A vista vem do endereço (o link de cada uma continua valendo, e o
   assistente ainda abre "tarefas").
   ===================================================== */
const AG_IC_LISTA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/></svg>';
const AG_SETA = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
function admTarefas() { return admAgendaMari(); }
function agCabecalho(lista) {
  const G = Tarefas.grupos();
  const pend = G.atrasadas.length + G.hoje.filter(o => !o.feita && o.x.tipo !== 'anotacao').length;
  return `<div class="pagehead agHead"><h1 class="pageh">${t('agTitle')}</h1>
    <nav class="agSeg" aria-label="Ver a agenda como">
      <a href="#/adm/agenda" class="${lista ? '' : 'on'}" ${lista ? '' : 'aria-current="page"'}>${AG_IC.cal}<span>Calendário</span></a>
      <a href="#/adm/tarefas" class="${lista ? 'on' : ''}" ${lista ? 'aria-current="page"' : ''}>${AG_IC_LISTA}<span>Tarefas</span>${pend ? `<span class="agBadge ${G.atrasadas.length ? 'bad' : ''}" aria-label="${pend} para fazer">${pend}</span>` : ''}</a>
    </nav></div>`;
}
function agGoogleLinha() {
  const lig = GCal.ligada();
  return `<details class="agGoo" ${admAgendaMari._goo ? 'open' : ''}><summary>${AG_IC.cal}<b>Google Agenda</b><span class="pill ${lig ? 'ok' : ''}">${lig ? '✓ ligado' : 'não ligado'}</span><span class="agGooV">${lig ? 'ver' : 'ligar'}</span></summary>${agCartaoGoogle()}</details>`;
}
function agLigaGoogleLinha(redesenha) {
  const d = document.querySelector('details.agGoo'); if (d) d.ontoggle = () => { admAgendaMari._goo = d.open; };
  agLigaCartaoGoogle(redesenha);
}
function agVistaLista() {
  const filtro = admAgendaMari._f || 'tudo';
  const G = Tarefas.grupos();
  const passa = (o) => filtro === 'tudo' || (filtro === 'pessoal' ? o.x.area === 'pessoal' : o.x.area !== 'pessoal');
  const temPessoal = Tarefas.all().some(x => x.area === 'pessoal');
  const bloco = (tit, lista, cls, semDia) => { const l = lista.filter(passa); return l.length ? `<p class="tfGrupo ${cls || ''}">${tit} · ${l.length}</p>${l.map(o => agLinhaTarefa(o, { semDia })).join('')}` : ''; };
  const corpo = [bloco('Atrasadas', G.atrasadas, 'bad'), bloco('Hoje', G.hoje, '', true), bloco('Amanhã', G.amanha, '', true), bloco('Próximos 7 dias', G.proximas), bloco('Mais pra frente', G.depois), bloco('Sem dia', G.semDia), bloco('Anotações', G.anotacoes)].join('');
  const feitas = G.feitas.filter(passa);
  return `<section class="card agLista">
      <div id="agForm">${agFormHtml(null, agHoje())}</div>
      ${temPessoal || filtro !== 'tudo' ? `<div class="agFiltro" role="group" aria-label="Mostrar">${[['tudo', 'Tudo'], ['pro', 'Trabalho'], ['pessoal', 'Pessoal']].map(([k, n]) => `<button type="button" class="${filtro === k ? 'on' : ''}" data-f="${k}" aria-pressed="${filtro === k}">${n}</button>`).join('')}</div>` : ''}
      <div id="tfLista">${corpo || '<p class="empty">Nada para fazer. Anote a primeira no campo acima — com dia, ela aparece no calendário.</p>'}
      ${feitas.length ? `<details class="agFeitas"><summary>Feitas · ${feitas.length}</summary>${feitas.map(o => agLinhaTarefa(o)).join('')}</details>` : ''}</div>
    </section>`;
}
function admAgendaMari() {
  agCss();
  const lista = /^#\/adm\/tarefas/.test(location.hash);
  if (lista) {
    admShell('agenda', agCabecalho(true) + agVistaLista() + agGoogleLinha());
    $$('[data-f]').forEach(b => b.onclick = () => { admAgendaMari._f = b.dataset.f; admAgendaMari(); });
    agLigaForm(document.getElementById('agForm'), admAgendaMari);
    agLigaLinhas(document.getElementById('tfLista'), admAgendaMari);
    agLigaGoogleLinha(admAgendaMari);
    return;
  }
  const cur = admAgendaMari._m || agHoje().slice(0, 7);
  const [Y, M] = cur.split('-').map(Number);
  const first = `${cur}-01`, daysIn = new Date(Y, M, 0).getDate(), last = `${cur}-${AG_PAD(daysIn)}`;
  const startWd = (new Date(first + 'T12:00:00').getDay() + 6) % 7;
  const deps = [];
  for (const x of Tours.all()) for (const d of Cal.departures(x.id, first, last)) {
    const left = Cal.seatsLeft(x.id, d.date, d.time, d.capacity); deps.push({ ...d, tour: x, left, booked: d.capacity - left });
  }
  const byDay = {};
  deps.forEach(d => (byDay[d.date] = byDay[d.date] || []).push(d));
  Bookings.all().filter(b => b.status !== 'cancelled' && b.date >= first && b.date <= last).forEach(b => {
    const lst = byDay[b.date] = byDay[b.date] || [];
    if (lst.some(d => d.time === b.time && d.tour && d.tour.id === b.tourId)) return;
    const x = Tours.get(b.tourId); if (!x) return;
    const cap = x.max || 0, left = Cal.seatsLeft(x.id, b.date, b.time, cap);
    lst.push({ date: b.date, time: b.time, capacity: cap, tour: x, left, booked: cap - left, pastOnly: true });
  });
  /* só as saídas com gente marcam o dia (o catálogo dela tem horário em quase todo dia) */
  const comGente = (d) => d.booked > 0;
  const tfDia = {};
  for (const x of Tarefas.all()) for (const d of Tarefas.dias(x, first, last)) (tfDia[d] = tfDia[d] || []).push(x);
  const sel = admAgendaMari._d && admAgendaMari._d.slice(0, 7) === cur ? admAgendaMari._d : (cur === agHoje().slice(0, 7) ? agHoje() : first);
  const WD = [5, 6, 7, 8, 9, 10, 11].map(d => new Date(2026, 0, d).toLocaleDateString(locale(), { weekday: 'short' }).replace('.', ''));
  const MN = [...Array(12)].map((_, m) => new Date(2026, m, 1).toLocaleDateString(locale(), { month: 'long' }));
  const conta = (iso) => {
    let nTour = 0, nTransfer = 0, nTarefa = 0, nPessoal = 0;
    for (const x of (byDay[iso] || []).filter(comGente)) { if (x.tour && x.tour.type === 'transfer') nTransfer++; else nTour++; }
    for (const x of (tfDia[iso] || [])) { const k = agMarcaTarefa(x); if (k === 'transfer') nTransfer++; else if (k === 'tour') nTour++; else if (k === 'pessoal') nPessoal++; else nTarefa++; }
    return { nTour, nTransfer, nTarefa, nPessoal, nG: GCal.eventosDoDia(iso).length };
  };
  const rotulo = (n) => [n.nTour ? n.nTour + ' tour' + (n.nTour > 1 ? 's' : '') : '', n.nTransfer ? n.nTransfer + ' transfer' + (n.nTransfer > 1 ? 's' : '') : '', n.nTarefa ? n.nTarefa + ' tarefa' + (n.nTarefa > 1 ? 's' : '') : '', n.nPessoal ? n.nPessoal + (n.nPessoal > 1 ? ' coisas pessoais' : ' coisa pessoal') : '', n.nG ? n.nG + ' no Google' : ''].filter(Boolean).join(' · ');
  let cells = '';
  for (let i = 0; i < startWd; i++) cells += '<span class="agc empty"></span>';
  for (let d = 1; d <= daysIn; d++) {
    const iso = `${cur}-${AG_PAD(d)}`, n = conta(iso);
    const mk = agMarcas(n.nTour, n.nTransfer, n.nPessoal, n.nTarefa, n.nG);
    const rot = rotulo(n);
    cells += `<button class="agc ${n.nTour + n.nTransfer ? 'has' : ''} ${iso === sel ? 'on' : ''} ${iso === agHoje() ? 'today' : ''}" data-d="${iso}" aria-label="${d}${rot ? ': ' + rot : ''}" ${iso === sel ? 'aria-pressed="true"' : ''}>
      <b>${d}</b><span class="agmk" aria-hidden="true">${mk}</span></button>`;
  }
  /* O DIA: tours, transfers, Google e tarefas numa lista só, pela hora */
  const itens = [];
  for (const d of (byDay[sel] || []).filter(comGente)) {
    const bs = DB.bookings.filter(b => b.tourId === d.tour.id && b.date === d.date && b.time === d.time && b.status !== 'cancelled');
    const gl = agGoogleLink(agEventoSaida(d.tour, d.date, d.time, bs));
    const tr = d.tour.type === 'transfer';
    itens.push([d.time || '', `<div class="deprow agIt"><div class="tinfo"><span class="tfK ${tr ? 'transfer' : 'tour'}">${tr ? AG_IC.carro + 'Transfer' : AG_IC.mala + 'Tour'}</span><b>${esc(d.time)} · ${esc(tl(resGrupo(d.tour, bs).name))}</b>
        <small>${t('agBooked', { n: d.booked })} · ${t('agFree', { n: d.left })}</small>
        <div class="paxlist">${bs.map(b => `<span class="pill ${Bookings.due(b) > 0 ? 'warn' : 'ok'}">${esc(String(b.name || '').split(' ')[0])} ×${esc(b.pax)}${Bookings.due(b) > 0 ? ' · no dia ' + eur(Bookings.due(b)) : ''}</span>`).join('')}
        ${GCal.ligada() ? '' : `<a class="tfB" target="_blank" rel="noopener" href="${esc(gl)}" title="Pôr no Google Agenda">${AG_IC.cal}Google</a>`}</div></div></div>`]);
  }
  for (const e of GCal.eventosDoDia(sel)) itens.push([e.hora || '', `<div class="tf agIt agG"><span class="ck ckG" aria-hidden="true">G</span><div class="tx"><b>${esc(e.titulo)}</b><small>${e.hora ? esc(e.hora + (e.horaFim ? '–' + e.horaFim : '')) : 'dia inteiro'}${e.local ? ' · ' + esc(e.local) : ''} · Google Agenda</small></div></div>`]);
  for (const o of Tarefas.doDia(sel)) itens.push([o.x.hora || '', agLinhaTarefa(o, { semDia: true })]);
  itens.sort((a, b) => (a[0] || '99:99').localeCompare(b[0] || '99:99'));
  const nSel = conta(sel), rotSel = rotulo(nSel);
  const dt = new Date(sel + 'T12:00:00').toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const rel = sel === agHoje() ? 'hoje' : sel === addDays(agHoje(), 1) ? 'amanhã' : '';
  admShell('agenda', `${agCabecalho(false)}
    <div class="two-col agDuas">
      <section class="card agCal">
        <div class="agMesNav">
          <button type="button" class="agSeta" id="agPrev" aria-label="${t('agPrev')}">${AG_SETA(-1)}</button>
          <b class="agMes">${MN[M - 1]} ${Y}</b>
          <button type="button" class="agSeta" id="agNext" aria-label="${t('agNext')}">${AG_SETA(1)}</button>
          <button type="button" class="mini" id="agNow">${t('agToday')}</button>
        </div>
        <div class="agrid head">${WD.map(w => `<span class="agwd">${w}</span>`).join('')}</div>
        <div class="agrid" id="agGrid">${cells}</div>
        <p class="why agLeg"><span>${AG_IC.mala}tour com turista</span><span>${AG_IC.carro}transfer</span><span>${AG_IC.casa}pessoal</span><span><i style="width:8px;height:8px;border-radius:2px;background:#5B8DEF;display:inline-block"></i>tarefa de trabalho</span>${GCal.ligada() ? '<span><i style="width:8px;height:8px;border-radius:50%;border:1.5px solid #4285F4;display:inline-block"></i>seu Google Agenda</span>' : ''}</p>
      </section>
      <section class="card agDia" aria-live="polite">
        <div class="agDiaT">${rel ? `<small class="agRel">${rel}</small>` : ''}<h2>${esc(dt.charAt(0).toUpperCase() + dt.slice(1))}</h2></div>
        <p class="agDiaRes">${rotSel ? esc(rotSel) : 'Dia livre — nada marcado.'}</p>
        <div class="agLinhas" id="agTfs">${itens.map(i => i[1]).join('')}</div>
        <div class="agAdd"><p class="tfGrupo">Anotar neste dia</p><div id="agForm">${agFormHtml(null, sel, { semDia: true })}</div></div>
      </section>
    </div>
    ${agGoogleLinha()}`);
  const shift = (n) => { const d = new Date(Y, M - 1 + n, 1); admAgendaMari._m = d.getFullYear() + '-' + AG_PAD(d.getMonth() + 1); admAgendaMari._d = null; admAgendaMari(); };
  $('#agPrev').onclick = () => shift(-1);
  $('#agNext').onclick = () => shift(1);
  $('#agNow').onclick = () => { admAgendaMari._m = agHoje().slice(0, 7); admAgendaMari._d = agHoje(); admAgendaMari(); };
  $$('#agGrid .agc[data-d]').forEach(c => c.onclick = () => { admAgendaMari._d = c.dataset.d; admAgendaMari(); });
  agLigaLinhas(document.getElementById('agTfs'), admAgendaMari);
  agLigaForm(document.getElementById('agForm'), admAgendaMari);
  agLigaGoogleLinha(admAgendaMari);
  /* os compromissos do Google do mês (uma vez a cada 10 min) */
  const c = GCal.eventosDoCache()[cur];
  if (GCal.ligada() && GCal.cfg().lerEventos !== false && (!c || Date.now() - c.em > 600000) && !admAgendaMari._lendo) {
    admAgendaMari._lendo = true;
    GCal.lerMes(cur).then(() => { admAgendaMari._lendo = false; if (location.hash.startsWith('#/adm/agenda') && !isBusyEditing()) admAgendaMari(); })
      .catch((e) => { admAgendaMari._lendo = false; toast('Google Agenda: ' + e.message); });
  }
}

/* =====================================================
   HOJE — proativo
   ===================================================== */
function agAniversarios(hoje, dias) {
  const out = [], F = DB.fichas || {};
  for (const [k, f] of Object.entries(F)) {
    const n = f && f.cadastro && f.cadastro.nascimento; if (!/^\d{4}-\d{2}-\d{2}$/.test(n || '')) continue;
    for (let i = 0; i <= dias; i++) { const d = addDays(hoje, i); if (d.slice(5) === n.slice(5)) { out.push({ chave: k, nome: f.cadastro.nomeCompleto || f.nome || k, dia: d }); break; } }
  }
  return out;
}
function admTodayMari() {
  agCss();
  if (temNuvem() && !(typeof painelTrancado === 'function' ? painelTrancado() : DB.settings.authRequired) && !isLoggedIn() && !admTodayMari._asked) {
    admTodayMari._asked = true;
    setTimeout(() => { if (confirm(t('protectWhy') + '\n\n' + t('protectNow') + '?')) go('/login'); }, 900);
  }
  const hoje = agHoje(), amanha = addDays(hoje, 1);
  const vivas = Bookings.all().filter(b => b.status === 'confirmed');
  const doDia = (d) => vivas.filter(b => b.date === d).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const hj = doDia(hoje), am = doDia(amanha);
  const late = vivas.filter(b => Bookings.due(b) > 0 && Bookings.dueDate(b) < hoje);
  /* sinal ainda não pago, de passeio que ainda vai acontecer (reserva com mais de 1 dia) */
  const semSinal = vivas.filter(b => b.date >= hoje && +b.total > 0 && typeof mariSinalFalta === 'function' && mariEhSinal(b) && mariSinalFalta(b) > 0 && String(b.createdAt || '').slice(0, 10) < hoje);
  const receberHoje = hj.filter(b => Bookings.due(b) > 0);
  const G = Tarefas.grupos(hoje);
  const pedidos = (DB.pedidos || []).filter(p => !p.respondido);
  const aniv = agAniversarios(hoje, 7);
  const semBrinde = typeof brindesPendentes === 'function' ? brindesPendentes() : [];
  const h = new Date().getHours();
  const ola = (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + ', ' + esc((typeof guiaNome === 'function' && guiaNome()) || 'Mari') + '.';
  const linhaRes = (b) => { const x = resPasseio(b); return `<div class="hj-item"><span class="hr">${esc(b.time || '')}</span>
    <div class="tx"><b>${esc(b.name)} · ${esc(b.pax)} pessoa${+b.pax > 1 ? 's' : ''}</b><small>${esc(x ? tl(x.name) : '')}${x && noIdioma(x.meeting) ? ' · ' + esc(noIdioma(x.meeting)) : ''}${Bookings.due(b) > 0 ? ` · <b style="color:var(--warn)">recebe no dia ${eur(Bookings.due(b))}</b>` : ' · pago'}</small></div>
    ${b.whats ? `<a class="mini" target="_blank" rel="noopener" href="${esc(waLink('Oi ' + b.name.split(' ')[0] + '! Tudo certo para ' + (b.date === hoje ? 'hoje' : 'amanhã') + ' às ' + b.time + '?', b.whats.replace(/\D/g, '')))}">WhatsApp</a>` : ''}</div>`; };
  const resumo = [hj.length ? `${hj.length} passeio${hj.length > 1 ? 's' : ''} hoje` : 'nenhum passeio hoje',
    receberHoje.length ? `receber ${eur(receberHoje.reduce((s, b) => s + Bookings.due(b), 0))} no dia` : '',
    (G.hoje.filter(o => !o.feita).length + G.atrasadas.length) ? `${G.hoje.filter(o => !o.feita).length + G.atrasadas.length} tarefa(s)` : '',
    pedidos.length ? `${pedidos.length} pedido(s) do site` : ''].filter(Boolean).join(' · ');
  admShell('today', `
    <h1 class="pageh">${ola}</h1>
    <p class="desc lead" style="margin-top:-6px">${esc(fmtDate(hoje))} · ${esc(resumo)}</p>
    ${late.length ? `<div class="alert bad">⚠ ${late.length} ${t('xAtrasados')} · ${eur(late.reduce((s, b) => s + Bookings.due(b), 0))} <button class="mini" id="goLate">${t('admBookings')} →</button></div>` : ''}
    ${semSinal.length ? `<div class="alert warn">Sinal ainda não pago: ${semSinal.slice(0, 4).map(b => `<a href="#/adm/clients/${encodeURIComponent(String(b.email || b.whats || b.name).toLowerCase())}">${esc(String(b.name || '').split(' ')[0])}</a> (${eur(mariSinalFalta(b))}, passeio ${esc(agDataCurta(b.date))})`).join(' · ')}${semSinal.length > 4 ? ' …' : ''}</div>` : ''}
    <div class="hj-grade">
      <section class="card hj-sec"><h3>Hoje <small>${esc(agDataCurta(hoje))}</small></h3>
        ${hj.length ? hj.map(linhaRes).join('') : '<p class="empty">Nenhum passeio reservado hoje.</p>'}
        ${receberHoje.length ? `<p class="why">💶 Receber no dia, em euro: ${receberHoje.map(b => `${esc(b.name.split(' ')[0])} ${eur(Bookings.due(b))}`).join(' · ')}</p>` : ''}</section>
      <section class="card hj-sec"><h3>Tarefas <small><a href="#/adm/tarefas">ver todas →</a></small></h3>
        <div id="hjTfs">${[...G.atrasadas, ...G.hoje].length ? [...G.atrasadas, ...G.hoje].map(o => agLinhaTarefa(o, { semNota: true })).join('') : '<p class="empty">Nada para hoje. 🎉</p>'}</div>
        <details style="margin-top:8px"><summary class="mini" style="display:inline-flex;cursor:pointer">+ Anotar</summary><div id="hjForm" style="margin-top:8px">${agFormHtml(null, hoje)}</div></details></section>
      <section class="card hj-sec"><h3>Amanhã <small>${esc(agDataCurta(amanha))}</small></h3>
        ${am.length ? am.map(linhaRes).join('') : '<p class="empty">Nenhum passeio amanhã.</p>'}
        ${G.amanha.length ? `<p class="tfGrupo">Tarefas</p>${G.amanha.map(o => `<div class="hj-item"><span class="hr">${esc(o.x.hora || '—')}</span><div class="tx"><b>${esc(o.x.texto)}</b></div></div>`).join('')}` : ''}</section>
      ${pedidos.length ? `<section class="card hj-sec"><h3>Pedidos do site <small>${pedidos.length} sem resposta</small></h3>
        ${pedidos.slice(0, 6).map(p => `<div class="hj-item"><div class="tx"><b>${esc(p.nome || 'Cliente')} <span class="tag">${p.tipo === 'mudanca' ? 'Mudança' : 'Personalize'}</span></b><small>${esc([p.quando, p.pessoas ? p.pessoas + ' pessoa(s)' : '', (p.gostos || []).slice(0, 3).join(', ')].filter(Boolean).join(' · '))}</small></div>
          ${p.whats ? `<a class="mini" target="_blank" rel="noopener" href="${esc(waLink('Oi ' + String(p.nome || '').split(' ')[0] + '! Recebi o seu pedido do passeio personalizado. ', String(p.whats).replace(/\D/g, '')))}">Responder</a>` : ''}
          ${typeof Orc !== 'undefined' && p.tipo !== 'mudanca' ? `<button type="button" class="mini" data-porc="${esc(p.id)}">Orçamento</button>` : ''}
          <button type="button" class="mini ghost" data-resp="${esc(p.id)}">✓ respondido</button></div>`).join('')}</section>` : ''}
      ${aniv.length ? `<section class="card hj-sec"><h3>Aniversários <small>próximos 7 dias</small></h3>
        ${aniv.map(a => `<div class="hj-item"><span class="hr">🎂</span><div class="tx"><b>${esc(a.nome)}</b><small>${a.dia === hoje ? 'hoje' : esc(agData(a.dia))}</small></div><a class="mini" href="#/adm/clients/${encodeURIComponent(a.chave)}">Ficha</a></div>`).join('')}</section>` : ''}
      ${semBrinde.length ? `<section class="card hj-sec"><h3>Brindes para mandar <small>${semBrinde.length}</small></h3>
        ${semBrinde.slice(0, 5).map(c => `<div class="hj-item"><span class="hr">🎁</span><div class="tx"><b>${esc(c.nome)}</b><small>${esc(c.motivo)}</small></div><a class="mini" href="#/adm/coupons">Mandar</a></div>`).join('')}</section>` : ''}
    </div>`);
  $('#goLate')?.addEventListener('click', () => go('/adm/bookings'));
  agLigaLinhas(document.getElementById('hjTfs'), admTodayMari);
  agLigaForm(document.getElementById('hjForm'), admTodayMari);
  $$('[data-porc]').forEach(b => b.onclick = () => {
    const p = (DB.pedidos || []).find(z => z.id === b.dataset.porc); if (!p) return;
    const chave = typeof fichaChavePara === 'function' ? fichaChavePara({ nome: p.nome, whats: p.whats }) : '';
    const o = Orc.novo({ cliente: { nome: p.nome || 'Cliente', chave }, titulo: p.nome || '', ini: p.ini || '', fim: p.fim || '',
      pessoas: [p.adultos ? p.adultos + ' adulto(s)' : '', p.criancas ? p.criancas + ' criança(s)' + (p.idades ? ' (' + p.idades + ')' : '') : ''].filter(Boolean).join(' + '),
      resumo: [...(p.precisaTxt || []), ...(p.kidsTxt || [])].slice(0, 4).join(' · ') });
    go('/adm/orcamentos/' + o.id);
  });
  $$('[data-resp]').forEach(b => b.onclick = () => { const p = (DB.pedidos || []).find(z => z.id === b.dataset.resp); if (p) { p.respondido = new Date().toISOString(); save(); admTodayMari(); } });
  if (typeof Coach !== 'undefined') Coach.start([
    { sel: '#nb-tarefas', txt: { pt: 'Tarefas e anotações, de trabalho e pessoais. Com dia, entram na Agenda e no seu Google Agenda.', en: 'Work and personal tasks and notes. With a date, they go to your Agenda and Google Calendar.' } },
    { sel: '#nb-bookings', txt: { pt: 'Cada reserva aparece aqui: quem pagou tudo, quem pagou o sinal, quem paga no dia.', en: 'Every booking lands here: paid in full, deposit only, or paying on the day.' } },
    { sel: '#viewSite', txt: { pt: 'A qualquer momento, veja o site exatamente como o cliente vê.', en: 'At any time, see the site exactly as your guest does.' } },
  ], 'tutorialAdm');
}

/* =====================================================
   AJUSTES → GOOGLE AGENDA (a ponte)
   ===================================================== */
/* tudo de uma vez para o Google Agenda (ou qualquer agenda): um arquivo .ics com os próximos 90 dias —
   passeios reservados e tarefas/compromissos com dia. Funciona sem ligar a ponte. */
function agBaixarIcs() {
  const hoje = agHoje(), ate = addDays(hoje, 90), ev = [];
  const porSaida = {};
  for (const b of Bookings.all()) if (b.status === 'confirmed' && b.date >= hoje && b.date <= ate) (porSaida[b.tourId + '|' + b.date + '|' + (b.time || '')] = porSaida[b.tourId + '|' + b.date + '|' + (b.time || '')] || []).push(b);
  for (const [k, bs] of Object.entries(porSaida)) { const [tid, d, h] = k.split('|'); const x = Tours.get(tid); if (x) ev.push(agEventoSaida(x, d, h, bs)); }
  for (const x of Tarefas.all()) for (const d of Tarefas.dias(x, hoje, ate)) if (!Tarefas.feitaEm(x, d)) ev.push(agEventoTarefa(x, d));
  if (!ev.length) return 0;
  const z = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const dt = (d, h) => d.replace(/-/g, '') + (h ? 'T' + h.replace(':', '') + '00' : '');
  const agora = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tour na Dinamarca//Agenda//PT', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Tour na Dinamarca', 'X-WR-TIMEZONE:Europe/Copenhagen'];
  for (const e of ev) {
    L.push('BEGIN:VEVENT', 'UID:' + z(e.id + ':' + e.data) + '@tournadinamarca', 'DTSTAMP:' + agora);
    if (e.hora) { L.push('DTSTART;TZID=Europe/Copenhagen:' + dt(e.data, e.hora), 'DTEND;TZID=Europe/Copenhagen:' + dt(e.data, e.horaFim && e.horaFim > e.hora ? e.horaFim : agSomaHora(e.hora, 60))); }
    else L.push('DTSTART;VALUE=DATE:' + dt(e.data), 'DTEND;VALUE=DATE:' + dt(addDays(e.data, 1)));
    L.push('SUMMARY:' + z(e.titulo));
    if (e.local) L.push('LOCATION:' + z(e.local));
    if (e.descricao) L.push('DESCRIPTION:' + z(e.descricao));
    if (e.lembrete) L.push('BEGIN:VALARM', 'TRIGGER:-PT' + (+e.lembrete) + 'M', 'ACTION:DISPLAY', 'DESCRIPTION:' + z(e.titulo), 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  const blob = new Blob([L.join('\r\n')], { type: 'text/calendar;charset=utf-8' }), u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = 'tour-na-dinamarca-agenda.ics'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1500);
  return ev.length;
}
window.agBaixarIcs = agBaixarIcs;
function agCartaoGoogle() {
  const c = GCal.cfg();
  return `<section class="card" id="gcCard"><h3>📅 Google Agenda</h3>
    ${GCal.ligada() ? `<p><span class="pill ok">✓ ligado</span> ${c.calendario ? 'Agenda: <b>' + esc(c.calendario) + '</b>' : ''} ${c.ultimo ? '· última sincronia ' + esc(new Date(c.ultimo).toLocaleString('pt-BR')) : ''}</p>
      <label class="optin"><input type="checkbox" id="gcTf" ${c.enviarTarefas !== false ? 'checked' : ''}><span><b>Mandar as tarefas e anotações com dia</b><small>Com lembrete no celular, na hora que você marcou.</small></span></label>
      <label class="optin"><input type="checkbox" id="gcPs" ${c.enviarPasseios !== false ? 'checked' : ''}><span><b>Mandar os passeios reservados</b><small>Com o nome de cada cliente, o WhatsApp e quanto ele paga no dia.</small></span></label>
      <label class="optin"><input type="checkbox" id="gcLe" ${c.lerEventos !== false ? 'checked' : ''}><span><b>Mostrar meus compromissos do Google na agenda do app</b><small>Só para você ver: o app não muda nada que você criou no Google.</small></span></label>
      <div class="fc-acoes" style="display:flex;gap:8px;flex-wrap:wrap"><button class="cta sm" id="gcSync">Sincronizar agora</button><button class="mini" id="gcTeste">Testar</button><button class="mini" id="gcVer">Ver o script de novo</button><button class="mini" id="gcIcs">Baixar tudo (.ics)</button><button class="mini ghost" id="gcDesliga">Desligar</button></div>`
    : `<p class="why">Ligue uma vez e o app passa a mandar sozinho, para o seu Google Agenda, as tarefas e os passeios reservados, com lembrete no celular. Seus compromissos pessoais do Google aparecem na agenda do app. Leva uns 5 minutos.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="cta sm" id="gcComecar">Ligar o Google Agenda</button><button class="mini" id="gcIcs">Baixar tudo de uma vez (.ics)</button></div>
      <p class="why" style="margin-top:8px">Sem ligar, cada tarefa e cada passeio tem o botão <b>Google</b> (um toque e entra). Ou baixe tudo de uma vez: no computador, abra o Google Agenda → ⚙ Configurações → <b>Importar e exportar</b> → Importar.</p>`}
    <div id="gcPassos"></div></section>`;
}
function agPassosGoogle(cont) {
  const c = GCal.cfg();
  const token = c.token || (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Date.now().toString(36));
  if (!c.token) GCal.grava({ token, ligado: false });
  cont.innerHTML = `<ol class="gcPassos">
      <li>No computador, abra <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener"><b>script.google.com</b></a> com a sua conta Google (a mesma do seu Google Agenda) → <b>Novo projeto</b>.</li>
      <li>Apague o que estiver lá, cole o código abaixo e clique em <b>Salvar</b> (💾). Dê o nome "Ponte Tour na Dinamarca".</li>
      <li>Clique em <b>Implantar → Nova implantação</b> → engrenagem → <b>App da Web</b>. Em "Executar como": <b>Eu</b>. Em "Quem pode acessar": <b>Qualquer pessoa</b>. Clique em <b>Implantar</b>.</li>
      <li>O Google pede autorização: <b>Autorizar acesso</b> → escolha a sua conta → se aparecer "o Google não verificou este app", clique em <b>Avançado → Acessar Ponte (não seguro)</b>. É o seu próprio script, só você usa.</li>
      <li>Copie o <b>URL do app da Web</b> (termina em <code>/exec</code>) e cole aqui embaixo.</li></ol>
    <textarea class="gcCod" id="gcCod" readonly>${esc(agScriptPonte(token))}</textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 12px"><button class="mini" id="gcCopia">Copiar o código</button></div>
    <label class="fld">URL do app da Web<input id="gcUrl" type="url" inputmode="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(c.url || '')}"></label>
    <button class="cta sm" id="gcSalva">Ligar e testar</button>`;
  cont.querySelector('#gcCopia').onclick = async () => { try { await navigator.clipboard.writeText(agScriptPonte(token)); toast('Código copiado'); } catch (e) { const ta = cont.querySelector('#gcCod'); ta.select(); document.execCommand('copy'); toast('Código copiado'); } };
  cont.querySelector('#gcSalva').onclick = async () => {
    const url = cont.querySelector('#gcUrl').value.trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) { toast('Cole o URL que termina em /exec'); return; }
    const b = cont.querySelector('#gcSalva'); b.disabled = true; b.textContent = 'Testando…';
    GCal.grava({ url, token, ligado: true });
    try {
      const r = await GCal.chama({ acao: 'teste' });
      GCal.grava({ calendario: r.calendario || '', fuso: r.fuso || '' });
      toast('Ligado! Agenda: ' + (r.calendario || 'principal'));
      const s = await GCal.sincronizar(true).catch(e => ({ erro: e.message }));
      if (s && s.erro) toast('Ligado, mas a primeira sincronia falhou: ' + s.erro);
      (location.hash.startsWith('#/adm/agenda') ? admAgendaMari : admSettings)();
    } catch (e) { GCal.grava({ ligado: false }); toast('Não funcionou: ' + e.message); b.disabled = false; b.textContent = 'Ligar e testar'; }
  };
}
function agLigaCartaoGoogle(redesenha) {
  redesenha = typeof redesenha === 'function' ? redesenha : admSettings;
  const card = document.getElementById('gcCard'); if (!card) return;
  const q = (s) => card.querySelector(s);
  if (q('#gcComecar')) q('#gcComecar').onclick = () => agPassosGoogle(q('#gcPassos'));
  if (q('#gcVer')) q('#gcVer').onclick = () => agPassosGoogle(q('#gcPassos'));
  for (const [id, k] of [['#gcTf', 'enviarTarefas'], ['#gcPs', 'enviarPasseios'], ['#gcLe', 'lerEventos']]) if (q(id)) q(id).onchange = (e) => { GCal.grava({ [k]: e.target.checked }); GCal.agendarEnvio(); };
  if (q('#gcSync')) q('#gcSync').onclick = async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Sincronizando…';
    try { const r = await GCal.sincronizar(true); toast(`Google Agenda em dia (${r.salvos || 0} enviado(s), ${r.apagados || 0} tirado(s))`); } catch (x) { toast('Google Agenda: ' + x.message); }
    redesenha(); };
  if (q('#gcTeste')) q('#gcTeste').onclick = async () => { try { const r = await GCal.chama({ acao: 'teste' }); toast('Funcionando · agenda ' + (r.calendario || '')); } catch (x) { toast('Não respondeu: ' + x.message); } };
  if (q('#gcDesliga')) q('#gcDesliga').onclick = () => { if (!confirm('Desligar a ponte com o Google Agenda? O que já está lá continua lá.')) return; GCal.grava({ ligado: false }); redesenha(); };
  if (q('#gcIcs')) q('#gcIcs').onclick = () => { const n = agBaixarIcs(); toast(n ? `Agenda baixada: ${n} compromisso(s). Agora é só importar no Google Agenda.` : 'Nada marcado nos próximos 90 dias.'); };
}

/* =====================================================
   LIGAR NO APP: aba nova, rotas e Ajustes
   ===================================================== */
STR.admTarefas = { pt: 'Tarefas', en: 'Tasks' };
/* 22/10: Tarefas saiu do menu — é a segunda vista da Agenda (o endereço #/adm/tarefas continua valendo) */
admToday = admTodayMari;
admAgenda = admAgendaMari;
const _viewAdmAgenda = viewAdm;
viewAdm = function (tab, arg) { if (tab === 'tarefas') return admTarefas(arg); return _viewAdmAgenda(tab, arg); };
const _admSettingsAgenda = admSettings;
admSettings = function () {
  _admSettingsAgenda();
  const stage = document.getElementById('stage'); if (!stage || document.getElementById('gcCard')) return;
  const ref = stage.querySelector('section.card'); if (!ref) return;
  ref.insertAdjacentHTML('beforebegin', agCartaoGoogle());
  agLigaCartaoGoogle();
};
/* uma reserva nova/mudada também vai para o Google (quando a ponte está ligada) */
if (typeof Bookings !== 'undefined') for (const k of ['create', 'criarManual', 'cancel', 'update', 'addPayment', 'payBalance']) {
  if (typeof Bookings[k] !== 'function') continue;
  const orig = Bookings[k];
  Bookings[k] = function () { const r = orig.apply(this, arguments); try { GCal.agendarEnvio(); } catch (e) {} return r; };
}
