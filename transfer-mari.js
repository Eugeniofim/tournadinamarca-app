/* =====================================================
   TRANSFER DE SAÍDA (14/12/2026)

   Pedido da Mari (23/11): "no transfer de saída pode aparecer apenas transfer
   de saída, porque ali não tem receptivo".
   No catálogo o serviço é UM só ("Transfer e receptivo"); na reserva ele tem
   sentido. O nome, a frase e o programa que o cliente lê no kit, no voucher,
   na fatura e nas mensagens passam a vir de resPasseio(b).

   De onde vem o sentido (trfTrecho):
   1. o que a Mari escolheu na ficha do cliente (b.trecho);
   2. senão, a viagem: com dois ou mais transfers em dias diferentes, o do
      primeiro dia é chegada e o do último é saída;
   3. um transfer só (ou um do meio): não dá para saber, fica o nome do catálogo.

   0.6.17 (14/12): na CHEGADA o kit dizia "Ponto de encontro: Saímos da sua
   hospedagem" para quem ainda está desembarcando. Na chegada o encontro passa a
   ser no desembarque; para a Mari e para a equipe, "Desembarque do aeroporto".
   ===================================================== */
'use strict';

const TRF_TRECHOS = { chegada: 'Chegada', saida: 'Saída', outro: 'Outro trecho' };
const TRF_VIAGEM_DIAS = 30;   /* mais que isso entre um transfer e outro = outra viagem */

const trfChave = (b) => String((b && (b.email || b.whats || b.name)) || '').toLowerCase();
const trfEh = (b) => { const x = b && Tours.get(b.tourId); return !!x && x.type === 'transfer'; };
const trfDias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

function trfTrecho(b) {
  if (!trfEh(b)) return '';
  if (TRF_TRECHOS[b.trecho]) return b.trecho;
  if (!trfChave(b) || !b.date) return '';
  const datas = [...new Set((DB.bookings || []).filter(z => z.status === 'confirmed' && z.date && trfEh(z) && trfChave(z) === trfChave(b)).map(z => z.date))].sort();
  const k = datas.indexOf(b.date); if (k < 0) return '';
  let ini = k, fim = k;
  while (ini > 0 && trfDias(datas[ini - 1], datas[ini]) <= TRF_VIAGEM_DIAS) ini--;
  while (fim < datas.length - 1 && trfDias(datas[fim], datas[fim + 1]) <= TRF_VIAGEM_DIAS) fim++;
  if (ini === fim) return '';
  return k === fim ? 'saida' : k === ini ? 'chegada' : '';
}

const TRF_DESEMBARQUE = { pt: 'Espero você no desembarque, com o seu nome na plaquinha', en: 'I wait for you at arrivals, with your name on a sign' };
const trfNoHotel = (x) => /hospedagem|hotel|accommodation/i.test([x.meeting && x.meeting.pt, x.meeting && x.meeting.en, x.meeting].filter(m => typeof m === 'string').join(' '));
/* o ponto de encontro para a Mari e a equipe (sem "espero você") */
function trfLocal(b) {
  const x = b ? Tours.get(b.tourId) : null; if (!x || !x.meeting) return '';
  return trfTrecho(b) === 'chegada' && trfNoHotel(x) ? 'Desembarque do aeroporto' : noIdioma(x.meeting);
}
/* o endereço que o mapa e a agenda do cliente entendem: a frase do desembarque não é um lugar */
const trfLugar = (encontro) => /desembarque|arrivals/i.test(String(encontro || '')) ? 'Copenhagen Airport' : '';

/* o passeio COMO ESTA RESERVA É: igual ao do catálogo, menos no transfer com sentido (cópia: o catálogo não muda) */
function resPasseio(b) {
  const x = b ? Tours.get(b.tourId) : null; if (!x) return x;
  const tr = trfTrecho(b);
  /* se a Mari escrever outro ponto de encontro no cadastro do transfer, vale o dela */
  if (tr === 'chegada' && trfNoHotel(x)) return Object.assign({}, x, { meeting: Object.assign({}, TRF_DESEMBARQUE) });
  if (tr !== 'saida' && tr !== 'outro') return x;
  /* as paradas que falam da chegada ("Recepção no aeroporto", "Chegada tranquila") saem */
  const stops = (x.stops || []).filter(p => !/recep|chegada|desembarque|arrival|welcome/i.test([p.n && p.n.pt, p.n && p.n.en].filter(Boolean).join(' ')));
  return Object.assign({}, x, { stops }, tr === 'saida'
    ? { name: { pt: 'Transfer de saída', en: 'Departure transfer' }, tagline: { pt: 'Do hotel ao aeroporto, com guia brasileira', en: 'From your hotel to the airport, with a Brazilian guide' } }
    : { name: { pt: 'Transfer', en: 'Transfer' }, tagline: { pt: '', en: '' } });
}
/* várias reservas na mesma saída da agenda: só muda o nome se TODAS forem do mesmo tipo */
function resGrupo(x, bs) {
  const l = (bs || []).map(resPasseio).filter(Boolean);
  return l.length && l.every(y => y.name.pt === l[0].name.pt) ? l[0] : x;
}

/* o local do evento na agenda dela: o do desembarque só se TODOS daquela saída estiverem chegando */
function trfLocalGrupo(x, bs) {
  const l = [...new Set((bs || []).map(trfLocal))];
  return l.length === 1 ? l[0] : (noIdioma(x.meeting) || '');
}

/* a escolha na ficha do cliente, embaixo do nome do serviço */
function trfSeletor(b) {
  if (!trfEh(b) || b.status === 'cancelled') return '';
  const at = trfTrecho(b);
  return `<label style="display:block;margin-top:4px"><small>Sentido: </small><select data-trecho="${esc(b.id)}" aria-label="Sentido deste transfer">${at ? '' : '<option value="" selected>escolha</option>'}${Object.entries(TRF_TRECHOS).map(([k, r]) => `<option value="${k}" ${at === k ? 'selected' : ''}>${r}</option>`).join('')}</select></label>`;
}
document.addEventListener('change', (e) => {
  const s = e.target && e.target.closest && e.target.closest('select[data-trecho]'); if (!s || !TRF_TRECHOS[s.value]) return;
  const b = Bookings.get(s.dataset.trecho); if (!b) return;
  b.trecho = s.value; save();
  /* a subida já refaz o kit que o cliente tem (kit-mari.js) */
  if (typeof cloudUpdateBooking === 'function') cloudUpdateBooking(b);
  if (typeof GCal !== 'undefined') GCal.agendarEnvio();
  const linha = s.closest('td') && s.closest('td').querySelector('b'); if (linha) linha.textContent = tl(resPasseio(b).name);
  toast('Pronto: o cliente vê "' + tl(resPasseio(b).name) + '"');
});
window.resPasseio = resPasseio; window.trfTrecho = trfTrecho; window.trfLocal = trfLocal; window.trfLugar = trfLugar;
