/* Service worker — app-guia
   Estratégia: rede primeiro (o app novo chega sempre que houver internet),
   cache como reserva (o app abre mesmo sem internet).
   Para publicar uma atualização: subir os arquivos novos e trocar a VERSION. */
'use strict';

const VERSION = 'mari-v0.6.17';
const CORE = [
  './', './index.html', './config.js', './app.js', './fx.js', './pix.js', './qr.js', './qrcode.js', './traduz.js', './idiomas.js', './store.js', './assistente.js', './auth.js', './logo.js', './cloud.js', './i18n.js', './prospecto.js', './tokens.css', './nuvem-itens.js', './transfer-mari.js', './agenda-mari.js', './hoje-mari.js', './brindes.js', './pdf-mari.js', './orcamento-mari.js', './publico-mari.js', './agencias-mari.js', './fatura-mari.js', './contrato-mari.js', './parceiros-mari.js', './equipe-mari.js', './voucher-mari.js', './pontos-mari.js', './roteiro-mari.js', './kit-mari.js', './mudanca-mari.js', './vitrine-mari.js', './ligar-mari.js', './ia-conta-mari.js', './ficha.js', './clientes-mari.js', './assistente-voz.js', './assistente-voz.css', './assistente-mari.js',
  './manifest.webmanifest', './capa.jpg', './home.jpg', './og.jpg', './og-mari.jpg', './fotos/barco.jpg', './fotos/aeroporto.jpg', './guia.jpg', './exemplo-1.jpg', './exemplo-2.jpg', './exemplo-3.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mari-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  /* O GitHub manda o index.html com max-age=600: o navegador guarda a pagina
     por 10 minutos e continua servindo a versao velha mesmo com recarga
     forcada. Para a pagina e para o codigo do app, furamos esse cache. */
  const ehApp = e.request.mode === 'navigate'
    || /\.(?:js|css|webmanifest)$/.test(url.pathname);
  e.respondWith(
    fetch(e.request, ehApp ? { cache: 'reload' } : undefined)
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() =>
        caches.match(e.request).then((hit) => hit ||
          (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
      )
  );
});
