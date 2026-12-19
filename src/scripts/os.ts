// GuiOs 26x.04p: gerenciador de janelas e o resto do comportamento da área de trabalho.
// Mistura três sistemas: a pele do Windows XP; o jeito de usar do Mac (Dock com lupa, busca,
// espiar, visão de todas as janelas, minimizar para o Dock); e o Linux (terminal bash, áreas de
// trabalho, Alt+arrastar, mensagens do systemd e um pinguim que espia de trás das janelas).
// No celular, vira uma tela de iPhone.

import { iniciarMinas } from './minas';
import { iniciarPaciencia } from './paciencia';

// As duas pastas de projetos. O id é também o nome da janela e o da pasta em ~/projetos.
type Pasta = 'pessoais' | 'profissionais';
const PASTAS: Record<Pasta, string> = { pessoais: 'Projetos pessoais', profissionais: 'Projetos profissionais' };
const idsPastas = Object.keys(PASTAS) as Pasta[];
const ehPasta = (id: string): id is Pasta => (idsPastas as string[]).includes(id);

interface Projeto {
  slug: string;
  titulo: string;
  resumo: string;
  tipo: string;
  situacao: string;
  codigo: 'privado' | 'aberto' | 'publico' | 'empresa';
  pasta: Pasta;
  stack: string[];
  demo: string | null;
  repo: string | null;
  capa: string | null;
  capaAlt: string;
}

interface Dados {
  nome: string;
  papel: string;
  email: string;
  github: string;
  linkedin: string;
  projetos: Projeto[];
}

type Geo = { x: number; y: number; w: number; h: number };

interface Janela {
  id: string;
  el: HTMLElement;
  aberta: boolean;
  min: boolean;
  max: boolean;
  area: number;
  geo: Geo | null;
  antes: Geo | null;
}

const $ = <T extends Element = HTMLElement>(sel: string, raiz: ParentNode = document) => raiz.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, raiz: ParentNode = document) => [...raiz.querySelectorAll<T>(sel)];

const raiz = document.documentElement;
const os = $('#os')!;
const dados: Dados = JSON.parse($('#os-dados')!.textContent || '{}');
const porSlug = new Map(dados.projetos.map((p) => [p.slug, p]));
const daPasta = (pasta: Pasta) => dados.projetos.filter((p) => p.pasta === pasta);

const movel = matchMedia('(max-width: 759px)');
const prefereEscuro = matchMedia('(prefers-color-scheme: dark)');
const prefereReduzir = matchMedia('(prefers-reduced-motion: reduce)');

const MENU_H = 28;
const DOCK_H = 86;

const local = {
  ler(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  gravar(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

const sessao = {
  ler(k: string) {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  gravar(k: string, v: string | null) {
    try {
      if (v === null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, v);
    } catch {}
  },
};

const semMovimento = () => prefereReduzir.matches || raiz.dataset.movimento === 'reduzido';
const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const limitarNum = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const icone = (id: string) => `<span class="ic-box" aria-hidden="true"><svg class="ic"><use href="#${id}"></use></svg></span>`;

let ultimoPonteiro = 'mouse';
document.addEventListener('pointerdown', (e) => (ultimoPonteiro = e.pointerType), true);

/* ============================================================
   Janelas
   ============================================================ */

const janelas = new Map<string, Janela>();
for (const el of $$('.janela')) {
  const id = el.dataset.janela!;
  janelas.set(id, { id, el, aberta: false, min: false, max: false, area: 1, geo: null, antes: null });
}

let zTopo = 20;
let ativa: string | null = null;
let areaAtual = 1;
let ultimaPasta: Pasta = 'profissionais'; // a pasta de projetos usada por último

function area(): Geo {
  const y = MENU_H + 6;
  return { x: 6, y, w: innerWidth - 12, h: innerHeight - y - DOCK_H };
}

const visiveis = () => [...janelas.values()].filter((j) => j.aberta && !j.min && j.area === areaAtual);
const porZ = (lista: Janela[]) => lista.sort((a, b) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex));

function enquadrar(g: Geo): Geo {
  const a = area();
  const w = Math.min(g.w, a.w);
  const h = g.h ? Math.min(g.h, a.h) : 0;
  return {
    w,
    h,
    x: limitarNum(g.x, a.x, a.x + a.w - w),
    y: limitarNum(g.y, a.y, a.y + a.h - (h || 220)),
  };
}

function geoPadrao(j: Janela): Geo {
  const a = area();
  const w = Math.min(Number(j.el.dataset.w) || 640, a.w);
  const h = j.el.dataset.h === 'auto' ? 0 : Math.min(Number(j.el.dataset.h) || 480, a.h);
  const desloc = (visiveis().length % 5) * 26;
  return enquadrar({
    w,
    h,
    x: Math.round(a.x + (a.w - w) / 2 + desloc + 20),
    y: Math.round(a.y + Math.max(0, (a.h - (h || 220)) / 2 - 24) + desloc * 0.7),
  });
}

function areaMax(): Geo {
  return area();
}

function aplicar(j: Janela) {
  const g = j.geo!;
  const s = j.el.style;
  s.left = `${g.x}px`;
  s.top = `${g.y}px`;
  s.width = `${g.w}px`;
  s.height = g.h ? `${g.h}px` : '';
}

function itemDock(id: string) {
  const item = $(`.dock-item[data-alvo="${id}"]`);
  return item && !item.hidden && item.getClientRects().length ? item : null;
}

function focar(id: string, op: { semUrl?: boolean } = {}) {
  const j = janelas.get(id);
  if (!j || !j.aberta) return;
  if (ativa !== id || Number(j.el.style.zIndex) < zTopo) j.el.style.zIndex = String(++zTopo);
  for (const o of janelas.values()) o.el.classList.toggle('ativa', o === j);
  ativa = id;
  if (ehPasta(id)) ultimaPasta = id;
  atualizarBarra();
  if (!op.semUrl) sincronizarUrl(false);
}

function focarTopo() {
  const topo = porZ(visiveis())[0];
  if (topo) {
    focar(topo.id);
    return;
  }
  ativa = null;
  for (const j of janelas.values()) j.el.classList.remove('ativa');
  atualizarBarra();
  sincronizarUrl(false);
}

function animarEntrada(el: HTMLElement, origem?: Element | null) {
  if (semMovimento()) return;
  const r = el.getBoundingClientRect();
  if (origem && origem.isConnected && origem.getClientRects().length) {
    const o = origem.getBoundingClientRect();
    const sx = Math.max(o.width / r.width, 0.04);
    const sy = Math.max(o.height / r.height, 0.04);
    const dx = o.left + o.width / 2 - (r.left + r.width / 2);
    const dy = o.top + o.height / 2 - (r.top + r.height / 2);
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.25 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1.04)' },
    );
  } else {
    el.animate([{ transform: 'scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], {
      duration: 220,
      easing: 'cubic-bezier(.2,.9,.3,1)',
    });
  }
}

// A "lâmpada mágica" do Mac: a janela afina e escorre para o ícone do Dock.
function animarGenio(el: HTMLElement, alvo: DOMRect, inverso = false) {
  const r = el.getBoundingClientRect();
  const s = Math.max(alvo.width / r.width, 0.04);
  const dx = alvo.left + alvo.width / 2 - (r.left + r.width / 2);
  const dy = alvo.top + alvo.height / 2 - (r.top + r.height / 2);
  const quadros: Keyframe[] = [
    { transform: 'none', opacity: 1, offset: 0 },
    { transform: `translate(${dx * 0.16}px, ${dy * 0.42}px) scale(.6, .82)`, opacity: 0.95, offset: 0.42 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s}, ${s * 0.5})`, opacity: 0, offset: 1 },
  ];
  const sequencia = inverso ? quadros.map((q) => ({ ...q, offset: 1 - (q.offset as number) })).reverse() : quadros;
  return el.animate(sequencia, {
    duration: 460,
    easing: inverso ? 'cubic-bezier(.2,.8,.3,1)' : 'cubic-bezier(.6,0,.8,.3)',
  });
}

function alvoDock(id: string): DOMRect {
  const item = itemDock(id);
  if (item) return item.getBoundingClientRect();
  return new DOMRect(innerWidth / 2 - 22, innerHeight - 52, 44, 44);
}

// As duas pastas de projetos no espaço livre: lado a lado quando cabem; senão em cascata, com a
// barra de título da de trás à mostra.
function arrumarPastas(x: number, larg: number) {
  const a = area();
  const h = Math.min(590, a.h - 20);
  const y = a.y + Math.max(10, (a.h - h) / 2 - 10);
  const [tras, frente] = idsPastas.map((id) => janelas.get(id)!);
  if (larg >= 1300) {
    const w = Math.min(760, (larg - 20) / 2);
    tras.geo = { x, y, w, h };
    frente.geo = { x: x + w + 20, y, w, h };
  } else {
    const passo = 38;
    const w = Math.min(900, larg) - passo;
    tras.geo = { x, y, w, h: h - passo };
    frente.geo = { x: x + passo, y: y + passo, w, h: h - passo };
  }
}

// "Abrir os projetos" abre as duas pastas. Se uma já está aberta, ela fica onde o visitante a deixou.
function abrirPastas(origem?: Element | null) {
  if (!movel.matches && idsPastas.every((id) => !janelas.get(id)!.aberta)) {
    const a = area();
    const margem = a.w >= 1000 ? 106 : 0;
    const larg = Math.min(a.w - margem * 2, 1560);
    arrumarPastas(a.x + (a.w - larg) / 2, larg);
  }
  for (const id of idsPastas) abrir(id, origem);
}

function abrir(id: string, origem?: Element | null, op: { semUrl?: boolean; geo?: Geo } = {}) {
  if (id === 'projetos') {
    abrirPastas(origem);
    return;
  }
  const j = janelas.get(id);
  if (!j) return;
  fecharPopovers();
  if (mcAtivo) sairMc();
  if (j.aberta && j.area !== areaAtual) irParaArea(j.area);
  if (j.aberta && j.min) {
    restaurar(j);
    return;
  }
  if (j.aberta) {
    focar(id, op);
    return;
  }

  if (movel.matches) esconderBalao();
  j.area = areaAtual;
  j.el.classList.remove('outra-area');
  j.aberta = true;
  j.min = false;
  j.geo = j.max ? areaMax() : enquadrar(op.geo ?? j.geo ?? geoPadrao(j));
  aplicar(j);
  j.el.classList.add('aberta');
  j.el.classList.remove('minimizada');

  // Caixas de altura automática ficam centralizadas depois de medidas.
  if (!j.geo.h) {
    const a = area();
    j.geo.y = Math.round(a.y + Math.max(0, (a.h - j.el.offsetHeight) / 2 - 30));
    aplicar(j);
  }

  focar(id, { semUrl: true });
  atualizarDock();
  animarEntrada(j.el, origem);
  pular(id);
  if (!op.semUrl) sincronizarUrl(true);

  if (id === 'terminal') mostrarAjudaInicial();
  if (id === 'minas' || id === 'paciencia' || id === 'sudoku') prepararJogo(id);
  if (id !== 'dialogo' && id !== 'cofre') {
    aoAbrirJanelaPg(id);
    falasAoAbrir(id);
  }
  const campo = id === 'terminal' ? $<HTMLInputElement>('[data-entrada] input', j.el) : null;
  if (campo && !movel.matches) campo.focus({ preventScroll: true });
  else if (id === 'dialogo') $<HTMLButtonElement>('.dialogo-acoes .xp-btn', j.el)?.focus({ preventScroll: true });
  else j.el.focus({ preventScroll: true });
}

function restaurar(j: Janela) {
  j.min = false;
  j.el.classList.remove('minimizada');
  focar(j.id);
  atualizarDock();
  if (!semMovimento()) animarGenio(j.el, alvoDock(j.id), true);
}

function fechar(id?: string | null, op: { semUrl?: boolean; semAnim?: boolean } = {}) {
  const j = id ? janelas.get(id) : null;
  if (!j || !j.aberta) return;
  j.aberta = false;
  const fim = () => {
    if (j.aberta) return;
    j.el.classList.remove('aberta', 'ativa', 'minimizada', 'outra-area');
    j.min = false;
  };
  if (op.semAnim || semMovimento() || j.min) fim();
  else
    j.el
      .animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.95)' }], {
        duration: 160,
        easing: 'ease-in',
      })
      .finished.then(fim, fim);
  atualizarDock();
  if (j.id === 'sobre' && !op.semAnim) falaSobreFechado();
  if (ativa === j.id) {
    ativa = null;
    const topo = porZ(visiveis())[0];
    if (topo) focar(topo.id, { semUrl: true });
    else atualizarBarra();
  }
  if (!op.semUrl) sincronizarUrl(false);
}

function fecharTodas(semAnim = false) {
  for (const j of janelas.values()) if (j.aberta) fechar(j.id, { semUrl: true, semAnim });
  sincronizarUrl(false);
}

function minimizar(id?: string | null) {
  const j = id ? janelas.get(id) : null;
  if (!j || !j.aberta || j.min || movel.matches) return;
  j.min = true;
  const fim = () => {
    if (j.min) j.el.classList.add('minimizada');
  };
  if (semMovimento()) fim();
  else animarGenio(j.el, alvoDock(j.id)).finished.then(fim, fim);
  if (ativa === j.id) {
    ativa = null;
    focarTopo();
  }
  atualizarDock();
}

function transicionar(j: Janela) {
  if (semMovimento()) {
    aplicar(j);
    return;
  }
  j.el.classList.add('transicao');
  aplicar(j);
  setTimeout(() => j.el.classList.remove('transicao'), 320);
}

function zoom(id?: string | null) {
  const j = id ? janelas.get(id) : null;
  if (!j || !j.aberta || movel.matches || j.el.dataset.h === 'auto') return;
  if (j.max) {
    j.geo = enquadrar(j.antes ?? geoPadrao(j));
    j.max = false;
  } else {
    j.antes = { ...j.geo! };
    j.geo = areaMax();
    j.max = true;
  }
  j.el.classList.toggle('maximizada', j.max);
  transicionar(j);
}

/* Áreas de trabalho (quatro, como num painel de Linux) */

function irParaArea(n: number) {
  if (n === areaAtual || n < 1 || n > 4 || movel.matches) return;
  const direcao = n > areaAtual ? 1 : -1;
  if (mcAtivo) sairMc();
  areaAtual = n;
  for (const j of janelas.values()) j.el.classList.toggle('outra-area', j.aberta && j.area !== n);
  for (const b of $$('[data-areas] button')) b.setAttribute('aria-pressed', String(b.dataset.cmd === `area:${n}`));
  ativa = null;
  focarTopo();
  atualizarDock();
  if (!semMovimento())
    $('.janelas')!.animate([{ transform: `translateX(${direcao * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
      duration: 280,
      easing: 'cubic-bezier(.2,.9,.3,1)',
    });
}

function moverParaArea(id: string | null, n: number) {
  const j = id ? janelas.get(id) : null;
  if (!j || !j.aberta || n < 1 || n > 4) return;
  j.area = n;
  j.el.classList.toggle('outra-area', n !== areaAtual);
  if (ativa === j.id && n !== areaAtual) {
    ativa = null;
    focarTopo();
  }
  atualizarDock();
}

function atualizarAreas() {
  for (const b of $$('[data-areas] button')) {
    const n = Number(b.dataset.cmd!.split(':')[1]);
    b.classList.toggle('ocupada', [...janelas.values()].some((j) => j.aberta && j.area === n));
  }
}

/* Arrastar e redimensionar */

function arrastar(ev: PointerEvent, j: Janela, alca: HTMLElement, modo: 'mover' | 'redim') {
  ev.preventDefault();
  const sx = ev.clientX;
  const sy = ev.clientY;
  let g0: Geo = { ...j.geo!, h: j.geo!.h || j.el.offsetHeight };
  let moveu = false;
  const sacode = modo === 'mover' ? medirSacudida(j) : null;
  alca.setPointerCapture(ev.pointerId);

  const mover = (m: PointerEvent) => {
    const dx = m.clientX - sx;
    const dy = m.clientY - sy;
    if (!moveu && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!moveu && j.max) {
      // Arrastar uma janela em zoom devolve o tamanho anterior, com o cursor no mesmo ponto da barra.
      const antes = j.antes ?? geoPadrao(j);
      const prop = (sx - j.geo!.x) / j.geo!.w;
      j.max = false;
      j.el.classList.remove('maximizada');
      g0 = { ...antes, x: sx - antes.w * prop, y: j.geo!.y };
    }
    moveu = true;
    if (modo === 'mover') {
      j.geo = {
        ...g0,
        h: j.el.dataset.h === 'auto' ? 0 : g0.h,
        x: limitarNum(g0.x + dx, 110 - g0.w, innerWidth - 110),
        y: limitarNum(g0.y + dy, MENU_H, innerHeight - 70),
      };
    } else {
      j.geo = { ...g0, w: Math.max(320, g0.w + dx), h: Math.max(200, g0.h + dy) };
    }
    aplicar(j);
    sacode?.(m.clientX);
  };
  const soltar = () => {
    if (moveu && modo === 'mover') contarArraste(j.id);
    alca.removeEventListener('pointermove', mover);
    alca.removeEventListener('pointerup', soltar);
    alca.removeEventListener('pointercancel', soltar);
  };
  alca.addEventListener('pointermove', mover);
  alca.addEventListener('pointerup', soltar);
  alca.addEventListener('pointercancel', soltar);
}

os.addEventListener('pointerdown', (ev) => {
  const alvo = ev.target as Element;
  const jEl = alvo.closest<HTMLElement>('.janela');
  if (!jEl || mcAtivo) return;
  const j = janelas.get(jEl.dataset.janela!)!;
  if (ativa !== j.id) focar(j.id);
  if (movel.matches || ev.button !== 0) return;
  if (ev.altKey && !alvo.closest('input, textarea')) {
    arrastar(ev, j, j.el, 'mover');
    return;
  }
  const barra = alvo.closest<HTMLElement>('.janela-barra');
  const alca = alvo.closest<HTMLElement>('.janela-alca');
  if (barra && !alvo.closest('button')) arrastar(ev, j, barra, 'mover');
  else if (alca && j.el.dataset.h !== 'auto') arrastar(ev, j, alca, 'redim');
});

os.addEventListener('dblclick', (ev) => {
  const alvo = ev.target as Element;
  const barra = alvo.closest('.janela-barra');
  if (barra && !alvo.closest('button')) zoom(barra.closest<HTMLElement>('.janela')!.dataset.janela);
});

let ajusteAgendado = false;
addEventListener('resize', () => {
  if (ajusteAgendado) return;
  ajusteAgendado = true;
  requestAnimationFrame(() => {
    ajusteAgendado = false;
    if (mcAtivo) sairMc();
    for (const j of janelas.values()) {
      if (!j.aberta || !j.geo) continue;
      j.geo = j.max ? areaMax() : enquadrar(j.geo);
      aplicar(j);
    }
  });
});

/* ============================================================
   Endereço: cada projeto tem URL própria (/projetos/<slug>/)
   ============================================================ */

function urlDe(id: string | null) {
  return (id && janelas.get(id)?.el.dataset.url) || '/';
}

function sincronizarUrl(novo: boolean) {
  const j = ativa ? janelas.get(ativa) : null;
  const url = urlDe(ativa);
  document.title = j?.el.dataset.url ? `${j.el.dataset.titulo} · ${dados.nome}` : `${dados.nome} · ${dados.papel}`;
  if (location.pathname === url) return;
  history[novo ? 'pushState' : 'replaceState'](null, '', url);
}

addEventListener('popstate', () => {
  const m = location.pathname.match(/^\/projetos\/([^/]+)\/?$/);
  const id = m ? `projeto-${m[1]}` : null;
  if (id && janelas.has(id)) {
    abrir(id, null, { semUrl: true });
    return;
  }
  for (const j of janelas.values()) if (j.aberta && j.el.dataset.url) fechar(j.id, { semUrl: true });
});

/* ============================================================
   Barra de menus, menus e popovers
   ============================================================ */

const nomeApp = $('[data-app-nome]')!;

function atualizarBarra() {
  const j = ativa ? janelas.get(ativa) : null;
  nomeApp.textContent = j?.el.dataset.app ?? 'Explorador';
}

function popoverDe(btn: Element) {
  const id = btn.getAttribute('aria-controls');
  return id ? document.getElementById(id) : null;
}

function fecharPopovers() {
  for (const b of $$('[data-pop][aria-expanded="true"]')) {
    b.setAttribute('aria-expanded', 'false');
    const p = popoverDe(b);
    if (p) p.hidden = true;
  }
}

function abrirPopover(btn: HTMLElement) {
  const p = popoverDe(btn);
  if (!p) return;
  btn.setAttribute('aria-expanded', 'true');
  p.hidden = false;
  if (p.classList.contains('menu-lista')) {
    const r = btn.getBoundingClientRect();
    p.style.left = `${Math.max(4, Math.min(r.left, innerWidth - p.offsetWidth - 6))}px`;
  }
  for (const b of $$<HTMLButtonElement>('[data-requer-janela]', p)) b.disabled = !ativa;
  if (p.id === 'menu-janela') preencherMenuJanela();
  if (p.id === 'central') sincronizarCentral();
}

function alternarPopover(btn: HTMLElement) {
  const aberto = btn.getAttribute('aria-expanded') === 'true';
  fecharPopovers();
  if (!aberto) abrirPopover(btn);
}

// Como no Mac: com um menu aberto, passar o mouse em outro título troca de menu.
for (const b of $$('.barra-menu [data-pop]')) {
  b.addEventListener('pointerenter', () => {
    const algum = $('.barra-menu [data-pop][aria-expanded="true"]');
    if (algum && algum !== b && popoverDe(algum)?.classList.contains('menu-lista') && popoverDe(b)?.classList.contains('menu-lista')) {
      fecharPopovers();
      abrirPopover(b);
    }
  });
}

function preencherMenuJanela() {
  const lista = $('[data-lista-janelas]')!;
  const abertas = [...janelas.values()].filter((j) => j.aberta);
  if (!abertas.length) {
    lista.innerHTML = '<button type="button" disabled>Nenhuma janela aberta</button>';
    return;
  }
  lista.innerHTML = abertas
    .map(
      (j) =>
        `<button type="button" role="menuitemradio" aria-checked="${j.id === ativa}" data-cmd="focar:${j.id}">${esc(
          j.el.dataset.titulo ?? j.id,
        )}${j.min ? ' <kbd>no Dock</kbd>' : ''}</button>`,
    )
    .join('');
}

const fmtDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

let viajandoNoTempo = false; // o relógio volta a 2018 (sete cliques nele)

function relogio() {
  if (viajandoNoTempo) return;
  const d = new Date();
  const dia = fmtDia.format(d).replace(/\./g, '').replace(/,/g, '');
  $('[data-relogio]')!.innerHTML = `<span class="dia">${esc(dia)}</span>${fmtHora.format(d)}`;
  $('[data-relogio-curto]')!.textContent = fmtHora.format(d);
  if ((local.ler('os.ceu') || 'dia') === 'dinamico') raiz.dataset.ceu = ceuDaHora();
}

/* ============================================================
   Aparência: esquemas do XP, céu dinâmico, movimento
   ============================================================ */

const coresTema: Record<string, string> = { azul: '#245ddb', oliva: '#93a96a', prata: '#c8c9d8', noir: '#111111' };

function ceuDaHora() {
  const h = new Date().getHours();
  return raiz.dataset.esquema === 'noir' || h < 6 || h >= 19 ? 'noite' : h >= 17 ? 'tarde' : 'dia';
}

function aplicarAparencia() {
  const pref = local.ler('os.esquema') || 'azul';
  raiz.dataset.esquema = pref === 'auto' ? (prefereEscuro.matches ? 'noir' : 'azul') : pref;
  const ceu = local.ler('os.ceu') || 'dia';
  raiz.dataset.ceu = ceu === 'dinamico' ? ceuDaHora() : ceu;
  if (local.ler('os.movimento') === 'reduzido') raiz.dataset.movimento = 'reduzido';
  else delete raiz.dataset.movimento;
  $('meta[name="theme-color"]')?.setAttribute('content', coresTema[raiz.dataset.esquema] ?? '#245ddb');
  sincronizarCentral();
}

function sincronizarCentral() {
  const esquema = local.ler('os.esquema') || 'azul';
  const ceu = local.ler('os.ceu') || 'dia';
  for (const b of $$('[data-cmd^="esquema:"]')) b.setAttribute('aria-pressed', String(b.dataset.cmd === `esquema:${esquema}`));
  for (const b of $$('[data-cmd^="ceu:"]')) b.setAttribute('aria-pressed', String(b.dataset.cmd === `ceu:${ceu}`));
  $<HTMLInputElement>('[data-movimento]')!.checked = raiz.dataset.movimento === 'reduzido';
}

prefereEscuro.addEventListener('change', aplicarAparencia);

// "Mostrar itens ocultos": revela a pasta System da área de trabalho.
function aplicarOcultos(mostrar: boolean, avisar = false) {
  if (mostrar) raiz.dataset.ocultos = '';
  else delete raiz.dataset.ocultos;
  local.gravar('os.ocultos', mostrar ? '1' : '0');
  for (const b of $$('[data-cmd="ocultos"]')) b.setAttribute('aria-checked', String(mostrar));
  $<HTMLInputElement>('[data-ocultos]')!.checked = mostrar;
  if (mostrar && avisar)
    mostrarBalao('Itens ocultos à mostra', 'Apareceu uma pasta System na área de trabalho. Ninguém sabe quem deixou ela ali.', null);
}

$<HTMLInputElement>('[data-ocultos]')!.addEventListener('change', (e) => aplicarOcultos((e.target as HTMLInputElement).checked, true));
$<HTMLInputElement>('[data-movimento]')!.addEventListener('change', (e) => {
  local.gravar('os.movimento', (e.target as HTMLInputElement).checked ? 'reduzido' : 'normal');
  aplicarAparencia();
});

/* ============================================================
   Dock
   ============================================================ */

const dock = $('.dock')!;

function atualizarDock() {
  for (const item of $$('.dock-item[data-alvo]')) {
    const j = janelas.get(item.dataset.alvo!);
    const rodando = !!j?.aberta;
    item.classList.toggle('rodando', rodando);
    if (item.closest('[data-dock-projetos]')) item.hidden = !rodando;
  }
  $('[data-dock-sep]')!.hidden = !$('[data-dock-projetos] .dock-item:not([hidden])');
  atualizarAreas();
  os.classList.toggle('tem-janela', visiveis().length > 0);
}

function pular(id: string) {
  const item = itemDock(id);
  if (!item || semMovimento()) return;
  item.classList.remove('pulando');
  void item.offsetWidth;
  item.classList.add('pulando');
  setTimeout(() => item.classList.remove('pulando'), 1150);
}

// A lupa do Dock: cada ícone cresce conforme a distância até o cursor.
dock.addEventListener('pointermove', (ev) => {
  if (ev.pointerType !== 'mouse' || semMovimento()) return;
  for (const item of $$('.dock-item:not([hidden])', dock)) {
    const r = item.getBoundingClientRect();
    const t = Math.max(0, 1 - Math.abs(ev.clientX - (r.left + r.width / 2)) / 150);
    item.style.setProperty('--z', (1 + 0.6 * t * t * (3 - 2 * t)).toFixed(3));
  }
});
dock.addEventListener('pointerleave', () => {
  for (const item of $$('.dock-item', dock)) item.style.setProperty('--z', '1');
});

/* ============================================================
   Explorador (as pastas Projetos pessoais e Projetos profissionais)
   ============================================================ */

interface Explorador {
  pasta: Pasta;
  el: HTMLElement;
  lista: HTMLElement;
  selecionado: string;
}

const exploradores = $$('[data-explorador]').map((el): Explorador => {
  const pasta = el.dataset.explorador as Pasta;
  return { pasta, el, lista: $('.pr-lista', el)!, selecionado: daPasta(pasta)[0]?.slug ?? '' };
});
const explDe = (pasta: Pasta) => exploradores.find((e) => e.pasta === pasta)!;
const explAtual = () => explDe(ultimaPasta);

const textoCodigo = { aberto: 'código aberto', publico: 'código público', privado: 'código privado', empresa: 'feito no trabalho' };

const itemPr = (slug: string) => $<HTMLElement>(`[data-explorador] .pr-item[data-slug="${slug}"]`);
const itensVisiveis = (ex: Explorador) => $$('.pr-item', ex.lista).filter((i) => !i.closest('li')!.hidden);

function selecionar(slug: string, rolar = true) {
  const p = porSlug.get(slug);
  if (!p) return;
  const ex = explDe(p.pasta);
  const explorador = ex.el;
  ex.selecionado = slug;
  for (const it of $$('.pr-item', ex.lista)) it.classList.toggle('sel', it.dataset.slug === slug);

  $('[data-detalhes]', explorador)!.innerHTML =
    `<b>${esc(p.titulo)}</b><p>${esc(p.tipo)}</p><p>${esc(p.situacao)} · ${textoCodigo[p.codigo]}</p>` +
    `<p>${esc(p.stack.slice(0, 4).join(', '))}</p>`;

  const demo = $<HTMLAnchorElement>('[data-tp="demo"]', explorador)!;
  demo.hidden = !p.demo;
  if (p.demo) demo.href = p.demo;
  const codigo = $<HTMLAnchorElement>('[data-tp="codigo"]', explorador)!;
  codigo.hidden = !p.repo;
  if (p.repo) codigo.href = p.repo;
  $('[data-tp="pedir"]', explorador)!.hidden = p.codigo !== 'privado';

  const img = $<HTMLImageElement>('[data-galeria-img]', explorador)!;
  if (p.capa) {
    img.src = p.capa;
    img.alt = p.capaAlt;
    img.hidden = false;
  } else img.hidden = true;
  $('[data-galeria-titulo]', explorador)!.textContent = p.titulo;
  $('[data-galeria-resumo]', explorador)!.textContent = p.resumo;

  atualizarStatus(ex);
  if (rolar) itemPr(slug)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (espiado) preencherEspiar(slug);
}

function atualizarStatus(ex: Explorador) {
  const n = itensVisiveis(ex).length;
  $('[data-status]', ex.el)!.textContent = `${n} ${n === 1 ? 'objeto' : 'objetos'}${ex.selecionado ? ' · 1 selecionado' : ''}`;
}

function moverSelecao(ex: Explorador, tecla: string) {
  const itens = itensVisiveis(ex);
  if (!itens.length) return;
  let i = itens.findIndex((it) => it.dataset.slug === ex.selecionado);
  if (i < 0) i = 0;
  const vista = ex.el.dataset.vista;
  let colunas = 1;
  if (vista === 'icones') {
    const topo = itens[0].offsetTop;
    colunas = Math.max(1, itens.filter((it) => it.offsetTop === topo).length);
  }
  const horizontal = vista !== 'lista';
  const passo: Record<string, number> = {
    ArrowRight: horizontal ? 1 : 0,
    ArrowLeft: horizontal ? -1 : 0,
    ArrowDown: vista === 'galeria' ? 0 : colunas,
    ArrowUp: vista === 'galeria' ? 0 : -colunas,
  };
  const novo = itens[limitarNum(i + (passo[tecla] ?? 0), 0, itens.length - 1)];
  selecionar(novo.dataset.slug!);
  novo.focus({ preventScroll: true });
}

for (const ex of exploradores) {
  ex.lista.addEventListener('click', (ev) => {
    const it = (ev.target as Element).closest<HTMLElement>('.pr-item');
    if (!it || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
    ev.preventDefault();
    selecionar(it.dataset.slug!, false);
    // Teclado (Enter), toque e celular abrem com um toque; o mouse pede duplo clique.
    if (ev.detail === 0 || ultimoPonteiro !== 'mouse' || movel.matches) abrir(`projeto-${it.dataset.slug}`, $('.ic-box', it));
  });

  ex.lista.addEventListener('dblclick', (ev) => {
    const it = (ev.target as Element).closest<HTMLElement>('.pr-item');
    if (it && ultimoPonteiro === 'mouse') abrir(`projeto-${it.dataset.slug}`, $('.ic-box', it));
  });

  $<HTMLInputElement>('[data-filtro]', ex.el)!.addEventListener('input', (ev) => {
    const q = normalizar((ev.target as HTMLInputElement).value.trim());
    for (const it of $$('.pr-item', ex.lista)) it.closest('li')!.hidden = !!q && !normalizar(it.dataset.texto ?? '').includes(q);
    const visiveisAgora = itensVisiveis(ex);
    if (visiveisAgora.length && !visiveisAgora.some((it) => it.dataset.slug === ex.selecionado)) selecionar(visiveisAgora[0].dataset.slug!);
    atualizarStatus(ex);
    filtroVazio(ex, (ev.target as HTMLInputElement).value.trim());
  });

  ex.el.addEventListener('click', (ev) => {
    const cab = (ev.target as Element).closest('.tp-cab');
    if (cab) cab.setAttribute('aria-expanded', String(cab.getAttribute('aria-expanded') !== 'true'));
  });
}

function definirVista(v: string) {
  if (!['icones', 'lista', 'galeria'].includes(v)) return;
  for (const ex of exploradores) ex.el.dataset.vista = v;
  for (const b of $$('[data-cmd^="vista:"]')) {
    const sim = b.dataset.cmd === `vista:${v}`;
    b.setAttribute(b.getAttribute('role') === 'menuitemradio' ? 'aria-checked' : 'aria-pressed', String(sim));
  }
  local.gravar('os.vista', v);
  if (v === 'galeria') for (const ex of exploradores) selecionar(ex.selecionado);
}

/* ============================================================
   Quick Look
   ============================================================ */

const espiarEl = $('[data-espiar]')!;
let espiado: string | null = null;

function preencherEspiar(slug: string) {
  const p = porSlug.get(slug);
  if (!p) return;
  espiado = slug;
  $('[data-espiar-titulo]', espiarEl)!.textContent = p.titulo;
  $('[data-espiar-nome]', espiarEl)!.textContent = p.titulo;
  $('[data-espiar-resumo]', espiarEl)!.textContent = `${p.resumo} ${p.tipo} · ${p.situacao}.`;
  $('[data-espiar-icone]', espiarEl)!.innerHTML = icone(`p-${slug}`);
  const img = $<HTMLImageElement>('[data-espiar-img]', espiarEl)!;
  img.hidden = !p.capa;
  if (p.capa) {
    img.src = p.capa;
    img.alt = p.capaAlt;
  }
}

function espiar(slug?: string) {
  if (!slug) return;
  if (espiado) {
    fecharEspiar();
    return;
  }
  fecharPopovers();
  preencherEspiar(slug);
  espiarEl.hidden = false;
  const painel = $('.espiar-painel', espiarEl)!;
  const origem = itemPr(slug);
  if (!semMovimento()) {
    if (origem && origem.getClientRects().length) animarEntrada(painel, $('.ic-box', origem));
    else animarEntrada(painel);
  }
}

function fecharEspiar() {
  espiarEl.hidden = true;
  espiado = null;
}

espiarEl.addEventListener('click', (ev) => {
  if (ev.target === espiarEl) fecharEspiar();
});

function vizinhoEspiado(passo: number) {
  const slugs = daPasta(porSlug.get(espiado ?? '')?.pasta ?? ultimaPasta).map((p) => p.slug);
  const i = slugs.indexOf(espiado ?? '');
  const novo = slugs[(i + passo + slugs.length) % slugs.length];
  selecionar(novo);
  preencherEspiar(novo);
}

/* ============================================================
   Spotlight
   ============================================================ */

interface Resultado {
  grupo: string;
  titulo: string;
  sub: string;
  icone: string;
  cmd: string;
  desc: string;
  extra: string;
  projeto?: Projeto;
}

const indice: Resultado[] = [
  { grupo: 'Aplicativos', titulo: PASTAS.pessoais, sub: 'Explorador', icone: 'i-pasta-pessoais', cmd: 'abrir:pessoais', desc: 'A pasta com o que o Guilherme faz por conta própria.', extra: 'pasta portfolio' },
  { grupo: 'Aplicativos', titulo: PASTAS.profissionais, sub: 'Explorador', icone: 'i-pasta-profissionais', cmd: 'abrir:profissionais', desc: 'A pasta com o que o Guilherme faz no trabalho.', extra: 'pasta portfolio trabalho empresa' },
  { grupo: 'Aplicativos', titulo: 'Sobre mim', sub: 'Sobre', icone: 'i-usuario', cmd: 'abrir:sobre', desc: 'Quem é o Guilherme e com o que ele trabalha.', extra: 'curriculo perfil guilherme' },
  { grupo: 'Aplicativos', titulo: 'Contato', sub: 'Correio', icone: 'i-correio', cmd: 'abrir:contato', desc: 'Mande um e-mail ou peça acesso a um repositório.', extra: 'email e-mail mensagem linkedin' },
  { grupo: 'Aplicativos', titulo: 'Terminal', sub: 'Prompt de comando', icone: 'i-terminal', cmd: 'abrir:terminal', desc: 'Para quem prefere digitar. Comece com "ajuda".', extra: 'cmd prompt console shell' },
  { grupo: 'Aplicativos', titulo: 'LEIA-ME.txt', sub: 'Bloco de notas', icone: 'i-bloco', cmd: 'abrir:leiame', desc: 'Como usar o GuiOs 26x.04p e os atalhos de teclado.', extra: 'ajuda atalhos leia me' },
  { grupo: 'Aplicativos', titulo: 'Paciência', sub: 'Jogo', icone: 'i-paciencia', cmd: 'abrir:paciencia', desc: 'O jogo de cartas, com a chuva de cartas quando você ganha.', extra: 'jogo cartas solitaire klondike' },
  { grupo: 'Aplicativos', titulo: 'Campo Minado', sub: 'Jogo', icone: 'i-minas', cmd: 'abrir:minas', desc: 'Três níveis. O primeiro clique é sempre seguro.', extra: 'jogo minas minesweeper' },
  { grupo: 'Aplicativos', titulo: 'Sudoku', sub: 'Jogo', icone: 'i-sudoku', cmd: 'abrir:sudoku', desc: 'Sete níveis, do Fácil ao Insano, com notas, dicas e conquistas.', extra: 'jogo numeros números' },
  { grupo: 'Aplicativos', titulo: 'Lixeira', sub: 'Lixeira', icone: 'i-lixeira-cheia', cmd: 'abrir:lixeira', desc: 'Tem uma coisa ali dentro.', extra: 'blog' },
  ...dados.projetos.map((p) => ({
    grupo: 'Projetos',
    titulo: p.titulo,
    sub: p.tipo,
    icone: `p-${p.slug}`,
    cmd: `projeto:${p.slug}`,
    desc: p.resumo,
    extra: `${p.stack.join(' ')} ${p.resumo} ${p.slug}`,
    projeto: p,
  })),
  { grupo: 'Ações', titulo: 'Atividades', sub: 'F3', icone: 'i-mc', cmd: 'mc', desc: 'Todas as janelas lado a lado.', extra: 'janelas visao geral mission control expose' },
  { grupo: 'Ações', titulo: 'Neofetch', sub: 'Terminal', icone: 'i-terminal', cmd: 'neofetch', desc: 'As informações do sistema, direto no terminal.', extra: 'linux sistema info' },
  { grupo: 'Ações', titulo: 'Central de controle', sub: 'Aparência', icone: 'i-controle', cmd: 'central', desc: 'Esquema de cores, céu e movimento.', extra: 'tema cores ajustes preferencias' },
  { grupo: 'Ações', titulo: 'Modo escuro (Noir)', sub: 'Esquema', icone: 'i-controle', cmd: 'esquema:noir', desc: 'O esquema Noir, escuro.', extra: 'tema dark escuro noir' },
  { grupo: 'Ações', titulo: 'Esquema Azul', sub: 'Esquema', icone: 'i-controle', cmd: 'esquema:azul', desc: 'O esquema padrão, azul.', extra: 'tema claro' },
  { grupo: 'Ações', titulo: 'Esquema Oliva', sub: 'Esquema', icone: 'i-controle', cmd: 'esquema:oliva', desc: 'Verde-oliva.', extra: 'tema verde' },
  { grupo: 'Ações', titulo: 'Esquema Prateado', sub: 'Esquema', icone: 'i-controle', cmd: 'esquema:prata', desc: 'Prateado, mais neutro.', extra: 'tema prata cinza silver' },
  { grupo: 'Ações', titulo: 'Copiar e-mail', sub: dados.email, icone: 'i-copiar', cmd: 'copiar-email', desc: dados.email, extra: 'email contato' },
  { grupo: 'Ações', titulo: 'GitHub', sub: 'Abre numa aba nova', icone: 'i-github', cmd: `link:${dados.github}`, desc: dados.github, extra: 'codigo repositorio' },
  { grupo: 'Ações', titulo: 'LinkedIn', sub: 'Abre numa aba nova', icone: 'i-linkedin', cmd: `link:${dados.linkedin}`, desc: dados.linkedin, extra: 'perfil curriculo' },
  { grupo: 'Ações', titulo: 'Desligar', sub: 'Sistema', icone: 'i-desligar', cmd: 'desligar', desc: 'Desligar, reiniciar ou fazer logoff.', extra: 'sair logoff reiniciar' },
];

const buscaEl = $('[data-busca]')!;
const campoBusca = $<HTMLInputElement>('[data-busca-campo]', buscaEl)!;
const listaBusca = $('[data-busca-lista]', buscaEl)!;
const prevBusca = $('[data-busca-prev]', buscaEl)!;
const resBusca = $('[data-busca-res]', buscaEl)!;
const vaziaBusca = $('[data-busca-vazia]', buscaEl)!;
let resultados: (Resultado & { nota: string })[] = [];
let selBusca = 0;

function buscar(q: string) {
  const termos = normalizar(q).split(/\s+/).filter(Boolean);
  if (!termos.length) return [];
  const achados: { r: Resultado; pontos: number; nota: string }[] = [];
  for (const r of indice) {
    const titulo = normalizar(r.titulo);
    const tudo = `${titulo} ${normalizar(r.sub)} ${normalizar(r.extra)}`;
    if (!termos.every((t) => tudo.includes(t))) continue;
    const frase = termos.join(' ');
    let pontos = 10;
    if (titulo.startsWith(frase)) pontos = 100;
    else if (titulo.split(/\s+/).some((p) => p.startsWith(termos[0]))) pontos = 70;
    else if (titulo.includes(frase)) pontos = 50;
    // Quando a busca bate numa tecnologia, ela aparece ao lado do projeto.
    let nota = r.sub;
    const tec = r.projeto?.stack.find((s) => normalizar(s).includes(termos[0]));
    if (tec && pontos < 50) nota = tec;
    if (r.grupo === 'Projetos') pontos += 5;
    achados.push({ r, pontos, nota });
  }
  return achados.sort((a, b) => b.pontos - a.pontos).map((a) => ({ ...a.r, nota: a.nota }));
}

function renderBusca() {
  const q = campoBusca.value;
  resultados = buscar(q);
  selBusca = 0;
  vaziaBusca.hidden = !q.trim() || resultados.length > 0;
  resBusca.classList.toggle('vazio', !resultados.length);
  if (!resultados.length) {
    listaBusca.innerHTML = '';
    prevBusca.innerHTML = '';
    return;
  }
  // O melhor resultado vem primeiro; o resto, agrupado.
  const [melhor, ...resto] = resultados;
  const grupos = new Map<string, number[]>();
  resto.forEach((r, i) => grupos.set(r.grupo, [...(grupos.get(r.grupo) ?? []), i + 1]));
  const linha = (i: number) => {
    const r = resultados[i];
    return `<li><button type="button" role="option" data-i="${i}">${icone(r.icone)}<span>${esc(r.titulo)}</span><small>${esc(r.nota)}</small></button></li>`;
  };
  let html = `<li class="grupo">Melhor resultado</li>${linha(0)}`;
  void melhor;
  for (const [grupo, idx] of grupos) html += `<li class="grupo">${esc(grupo)}</li>${idx.map(linha).join('')}`;
  listaBusca.innerHTML = html;
  marcarBusca();
}

function marcarBusca() {
  for (const b of $$('button[data-i]', listaBusca)) {
    const sim = Number(b.dataset.i) === selBusca;
    b.classList.toggle('sel', sim);
    b.setAttribute('aria-selected', String(sim));
    if (sim) b.scrollIntoView({ block: 'nearest' });
  }
  const r = resultados[selBusca];
  if (!r) return;
  prevBusca.innerHTML = r.projeto?.capa
    ? `<img src="${esc(r.projeto.capa)}" alt="" /><h3>${esc(r.titulo)}</h3><p>${esc(r.desc)}</p><p><small>${esc(r.projeto.stack.join(' · '))}</small></p>`
    : `${icone(r.icone)}<h3>${esc(r.titulo)}</h3><p>${esc(r.desc)}</p>`;
}

function abrirBusca() {
  fecharPopovers();
  fecharEspiar();
  if (mcAtivo) sairMc();
  buscaEl.hidden = false;
  campoBusca.value = '';
  renderBusca();
  campoBusca.focus();
}

function fecharBusca() {
  buscaEl.hidden = true;
}

function executarBusca(i: number) {
  const r = resultados[i];
  if (!r) return;
  fecharBusca();
  executar(r.cmd, r.grupo === 'Projetos' ? itemPr(r.projeto!.slug) : null);
}

campoBusca.addEventListener('input', renderBusca);
listaBusca.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('button[data-i]');
  if (b) executarBusca(Number(b.dataset.i));
});
listaBusca.addEventListener('pointermove', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('button[data-i]');
  if (b && Number(b.dataset.i) !== selBusca) {
    selBusca = Number(b.dataset.i);
    marcarBusca();
  }
});
buscaEl.addEventListener('click', (ev) => {
  if (ev.target === buscaEl) fecharBusca();
});

/* ============================================================
   Mission Control
   ============================================================ */

let mcAtivo = false;

function entrarMc() {
  if (movel.matches) return;
  const lista = porZ(visiveis()).reverse();
  if (!lista.length) return;
  fecharPopovers();
  mcAtivo = true;
  os.classList.add('mc');
  const n = lista.length;
  const colunas = Math.ceil(Math.sqrt(n));
  const linhas = Math.ceil(n / colunas);
  const margem = 50;
  const topo = MENU_H + 30;
  const cw = (innerWidth - 2 * margem) / colunas;
  const ch = (innerHeight - topo - DOCK_H - 40) / linhas;
  lista.forEach((j, i) => {
    const c = i % colunas;
    const l = Math.floor(i / colunas);
    const naLinha = Math.min(colunas, n - l * colunas);
    const w = j.el.offsetWidth;
    const h = j.el.offsetHeight;
    const s = Math.min(1, (cw - 40) / w, (ch - 60) / h);
    const cx = margem + ((colunas - naLinha) * cw) / 2 + c * cw + cw / 2;
    const cy = topo + l * ch + ch / 2 - 10;
    j.el.style.setProperty('--mc-s', String(s));
    j.el.style.transform = `translate(${cx - (j.el.offsetLeft + w / 2)}px, ${cy - (j.el.offsetTop + h / 2)}px) scale(${s})`;
  });
}

function sairMc(foco?: string) {
  if (!mcAtivo) return;
  mcAtivo = false;
  os.classList.remove('mc');
  os.classList.add('saindo-mc');
  for (const j of janelas.values()) j.el.style.transform = '';
  setTimeout(() => os.classList.remove('saindo-mc'), 420);
  if (foco) focar(foco);
}

const alternarMc = () => (mcAtivo ? sairMc() : entrarMc());

/* ============================================================
   Balão, caixas de mensagem, lixeira
   ============================================================ */

const balao = $('[data-balao]')!;
const balaoTitulo = $('strong', balao)!;
const balaoTexto = $('[data-balao-texto]', balao)!;
const balaoPadrao = { titulo: balaoTitulo.innerHTML, texto: balaoTexto.innerHTML };
let balaoTimer = 0;
let balaoAcao: string | null = null;

function mostrarBalao(titulo?: string, texto?: string, acao: string | null = 'abrir:leiame') {
  balaoTitulo.innerHTML = titulo ? `${icone('i-info')} ${esc(titulo)}` : balaoPadrao.titulo;
  if (texto) balaoTexto.textContent = texto;
  else if (movel.matches) balaoTexto.textContent = 'Toque num app para abrir. Para voltar, toque na barrinha embaixo da tela.';
  else balaoTexto.innerHTML = balaoPadrao.texto;
  balaoAcao = acao;
  balao.hidden = false;
  balao.classList.remove('saindo');
  clearTimeout(balaoTimer);
  balaoTimer = window.setTimeout(esconderBalao, titulo ? 3500 : 9000);
}

function esconderBalao() {
  if (balao.hidden) return;
  balao.classList.add('saindo');
  setTimeout(() => {
    balao.hidden = true;
    balao.classList.remove('saindo');
  }, 300);
}

balao.addEventListener('click', (ev) => {
  const acao = balaoAcao;
  esconderBalao();
  if (!(ev.target as Element).closest('.balao-fechar') && acao) executar(acao);
});

interface BotaoDialogo {
  rotulo: string;
  cmd: string;
  primario?: boolean;
}

function dialogo(titulo: string, iconeId: string, html: string, botoes: BotaoDialogo[]) {
  const j = janelas.get('dialogo')!;
  if (j.aberta) fechar('dialogo', { semAnim: true, semUrl: true });
  $('.janela-titulo', j.el)!.textContent = titulo;
  j.el.dataset.titulo = titulo;
  $('.janela-icone use', j.el)!.setAttribute('href', `#${iconeId}`);
  $('[data-dlg-icone] use', j.el)!.setAttribute('href', `#${iconeId}`);
  $('[data-dlg-texto]', j.el)!.innerHTML = html;
  $('[data-dlg-acoes]', j.el)!.innerHTML = botoes
    .map((b) => `<button class="xp-btn${b.primario ? ' primario' : ''}" type="button" data-cmd="${esc(b.cmd)}">${esc(b.rotulo)}</button>`)
    .join('');
  j.geo = null;
  abrir('dialogo', null, { semUrl: true });
}

function esvaziarLixeira() {
  $('[data-lixeira] .pr-item')?.remove();
  $('.lixeira-vazia')!.hidden = false;
  $('[data-lixeira-status]')!.textContent = '0 objetos';
  $<HTMLButtonElement>('[data-esvaziar]')!.disabled = true;
  for (const u of $$('.ic-lixeira use')) u.setAttribute('href', '#i-lixeira');
  $('#janela-lixeira .janela-icone use')?.setAttribute('href', '#i-lixeira');
}

/* ============================================================
   Inicialização, logoff e desligamento
   ============================================================ */

const bootEl = $('[data-boot]')!;
const desligarEl = $('[data-desligar]')!;
const desligadaEl = $('[data-desligada]')!;

const OK = '[  <b class="log-ok">OK</b>  ]';
const espera = (ms: number) => new Promise<void>((pronto) => setTimeout(pronto, ms));
const nomesEsquema: Record<string, string> = { azul: 'Azul', oliva: 'Oliva', prata: 'Prata', noir: 'Noir' };

function digitarLog(el: HTMLElement, linhas: string[], passo: number) {
  el.innerHTML = '';
  return new Promise<void>((pronto) => {
    let i = 0;
    const t = window.setInterval(() => {
      if (i >= linhas.length) {
        clearInterval(t);
        pronto();
        return;
      }
      el.insertAdjacentHTML('beforeend', `${linhas[i++]}\n`);
    }, passo);
  });
}

function linhasBoot() {
  return [
    '[    0.000000] Linux version 6.11.0-guios (guilherme@guios) #2026 SMP PREEMPT_DYNAMIC',
    '[    0.418273] Carregando o GuiOs 26x.04p...',
    `${OK} Iniciado o Registro do Sistema.`,
    `${OK} Montado /home/guilherme.`,
    ...idsPastas.map((id) => `${OK} Montado /home/guilherme/projetos/${id} (${daPasta(id).length} itens).`),
    `${OK} Iniciado o Gerenciador de Janelas.`,
    `${OK} Carregado o esquema de cores ${nomesEsquema[raiz.dataset.esquema ?? 'azul'] ?? 'Azul'}.`,
    `${OK} Iniciado o Dock.`,
    `${OK} Agente infiltrado. Ninguém percebeu.`,
    `${OK} Alcançado o alvo Área de Trabalho.`,
  ];
}

function layoutInicial() {
  let ids: string[] = JSON.parse((movel.matches ? os.dataset.inicialMovel : os.dataset.inicial) || '[]');
  const a = area();
  if (!movel.matches && ids.includes('profissionais') && ids.includes('sobre')) {
    if (a.w >= 1180 && a.h >= 520) {
      const ws = 370;
      const xs = a.x + a.w - ws - 24;
      const sobre = janelas.get('sobre')!;
      sobre.geo = { x: xs, y: a.y + 10, w: ws, h: Math.min(600, a.h - 10) };
      arrumarPastas(112, xs - 112 - 28);
    } else {
      ids = [...idsPastas];
      const margem = a.w >= 1000 ? 106 : 0;
      arrumarPastas(a.x + margem, a.w - margem);
    }
  }
  for (const id of ids) abrir(id, null, { semUrl: true });
  sincronizarUrl(false);
}

function iniciarSessao(comBalao: boolean) {
  layoutInicial();
  if (comBalao) setTimeout(() => mostrarBalao(), 900);
}

function ligar(forcar = false) {
  desligadaEl.hidden = true;
  desligadaEl.classList.remove('com-log');
  const jaLigou = sessao.ler('os.ligado') === '1';
  // A tela de inicialização aparece na primeira visita à página inicial. Quem chega por um link de
  // projeto vai direto ao conteúdo.
  const naInicial = location.pathname === '/' && !('erro404' in os.dataset);
  if (!forcar && (jaLigou || !naInicial)) {
    sessao.gravar('os.ligado', '1');
    iniciarSessao(!jaLigou);
    return;
  }
  fecharTodas(true);
  bootEl.hidden = false;
  bootEl.classList.remove('saindo');
  let feito = false;
  const terminar = () => {
    if (feito) return;
    feito = true;
    sessao.gravar('os.ligado', '1');
    bootEl.classList.remove('com-log');
    bootEl.classList.add('saindo');
    iniciarSessao(!jaLigou);
    setTimeout(() => {
      bootEl.hidden = true;
      bootEl.classList.remove('saindo');
    }, 500);
  };
  // Primeiro as mensagens do systemd, depois a marca com a barrinha de blocos.
  const comLog = !semMovimento();
  bootEl.classList.toggle('com-log', comLog);
  const log = comLog ? digitarLog($('[data-boot-log]')!, linhasBoot(), 70).then(() => espera(250)) : Promise.resolve();
  log.then(() => {
    bootEl.classList.remove('com-log');
    setTimeout(terminar, semMovimento() ? 600 : 1300);
  });
  bootEl.addEventListener('click', terminar, { once: true });
}

function mostrarDesligar() {
  fecharPopovers();
  if (mcAtivo) sairMc();
  os.classList.add('cinza');
  desligarEl.hidden = false;
  $<HTMLButtonElement>('[data-cmd="cancelar-desligar"]', desligarEl)!.focus();
}

function esconderDesligar() {
  os.classList.remove('cinza');
  desligarEl.hidden = true;
}

async function desligarAgora() {
  const abertas = [...janelas.values()].filter((j) => j.aberta).length;
  esconderDesligar();
  fecharTodas(true);
  esconderPinguim(true);
  sessao.gravar('os.ligado', null);
  desligadaEl.hidden = false;
  if (semMovimento()) return;
  desligadaEl.classList.add('com-log');
  await digitarLog(
    $('[data-desligar-log]')!,
    [
      `${OK} O agente saiu sem deixar rastros.`,
      `${OK} Parado o Dock.`,
      `${OK} ${abertas === 1 ? 'Fechada 1 janela' : `Fechadas ${abertas} janelas`}.`,
      `${OK} Desmontado /home/guilherme/projetos.`,
      `${OK} Parado o Gerenciador de Janelas.`,
      `${OK} Alcançado o alvo Desligar.`,
      '[   12.004211] reboot: Desligando',
    ],
    90,
  );
  await espera(450);
  desligadaEl.classList.remove('com-log');
}

/* ============================================================
   Celular: barra de início (tocar ou deslizar para cima volta à tela inicial)
   ============================================================ */

const barraHome = $('[data-barra-home]')!;
let inicioToque = 0;
barraHome.addEventListener('pointerdown', (e) => (inicioToque = e.clientY));
barraHome.addEventListener('pointerup', (e) => {
  if (inicioToque - e.clientY > -10) fecharTodas();
});
barraHome.addEventListener('click', (e) => e.preventDefault());

/* ============================================================
   Terminal: um bash com pastas de mentira (~/projetos, LEIA-ME.txt...)
   ============================================================ */

const terminal = $('[data-terminal]')!;
const saida = $('[data-saida]', terminal)!;
const formTerminal = $<HTMLFormElement>('[data-entrada]', terminal)!;
const entrada = $<HTMLInputElement>('input', formTerminal)!;
const cwdEl = $('[data-cwd]', terminal)!;
const historico: string[] = [];
let posHistorico = -1;
let cwd: string[] = [];
const inicioSessao = Date.now();

function escrever(texto: string, classe?: string) {
  const s = document.createElement('span');
  if (classe) s.className = classe;
  s.textContent = texto;
  saida.append(s);
}

function escreverHtml(html: string) {
  saida.insertAdjacentHTML('beforeend', html);
}

const caminhoTexto = (c: string[]) => (c.length ? `~/${c.join('/')}` : '~');
const promptHtml = () =>
  modoClaude ? '<b class="t-claude">&gt;</b> ' :
  `<b class="t-verde">${humano() ? 'humano' : 'guilherme'}@guios</b>:<b class="t-azul">${esc(caminhoTexto(cwd))}</b>$ `;
const minutosLigado = () => Math.max(1, Math.round((Date.now() - inicioSessao) / 60_000));
const lixeiraCheia = () => !!$('[data-lixeira] .pr-item');

const ARQUIVOS_HOME = ['LEIA-ME.txt', 'sobre.txt', 'contato.txt'];

// Caminho como lista de pastas a partir de /home/guilherme. Devolve null se sair de casa.
function resolver(arg: string): string[] | null {
  if (!arg) return [...cwd];
  if (arg === '~') return [];
  let base: string[];
  let partes: string[];
  if (arg.startsWith('~/')) {
    base = [];
    partes = arg.slice(2).split('/');
  } else if (arg.startsWith('/')) {
    const abs = arg.split('/').filter(Boolean);
    if (abs[0] !== 'home' || abs[1] !== 'guilherme') return null;
    base = [];
    partes = abs.slice(2);
  } else {
    base = [...cwd];
    partes = arg.split('/');
  }
  for (const p of partes) {
    if (!p || p === '.') continue;
    if (p === '..') base.pop();
    else base.push(p);
  }
  return base;
}

function tipo(c: string[] | null): 'dir' | 'arq' | null {
  if (!c) return null;
  if (c.length === 0) return 'dir';
  if (c.length === 1)
    return ['projetos', '.lixeira', 'System'].includes(c[0]) ? 'dir' : ARQUIVOS_HOME.includes(c[0]) ? 'arq' : null;
  if (c[0] === 'System') return c.length === 2 && c[1] === 'README_FINAL_FINAL_2.txt' ? 'arq' : null;
  if (c[0] === 'projetos' && ehPasta(c[1])) {
    if (c.length === 2) return 'dir';
    if (porSlug.get(c[2])?.pasta !== c[1]) return null;
    return c.length === 3 ? 'dir' : c.length === 4 && c[3] === 'README.md' ? 'arq' : null;
  }
  if (c[0] === '.lixeira' && c.length === 2 && c[1] === 'portfolio-v1.html' && lixeiraCheia()) return 'arq';
  return null;
}

function listar(c: string[], ocultos: boolean): { nome: string; dir: boolean }[] {
  if (c.length === 0)
    return [
      ...(ocultos ? [{ nome: '.lixeira', dir: true }, { nome: 'System', dir: true }] : []),
      { nome: 'projetos', dir: true },
      ...ARQUIVOS_HOME.map((nome) => ({ nome, dir: false })),
    ];
  if (c[0] === 'projetos' && c.length === 1) return idsPastas.map((nome) => ({ nome, dir: true }));
  if (c[0] === 'projetos' && c.length === 2) return daPasta(c[1] as Pasta).map((p) => ({ nome: p.slug, dir: true }));
  if (c[0] === 'projetos' && c.length === 3) return [{ nome: 'README.md', dir: false }];
  if (c[0] === '.lixeira') return lixeiraCheia() ? [{ nome: 'portfolio-v1.html', dir: false }] : [];
  if (c[0] === 'System') return [{ nome: 'README_FINAL_FINAL_2.txt', dir: false }];
  return [];
}

function lerArquivo(c: string[]) {
  const nome = c.join('/');
  if (nome === 'LEIA-ME.txt') return `${$('.bloco')?.textContent ?? ''}\n`;
  if (nome === 'System/README_FINAL_FINAL_2.txt') return `${$('#janela-readme-final .bloco')?.textContent ?? ''}\n`;
  if (nome === 'sobre.txt')
    return (
      `${dados.nome}\n${dados.papel} · Brasil\nConstruo produtos digitais de ponta a ponta.\n\n` +
      'Tecnologias: TypeScript · Python · APIs · IA\nInteresses:  Software · Automação · Produtos\n\n' +
      'Gosto de transformar problemas em software. Trabalho da arquitetura e dos dados à interface,\n' +
      'automação e infraestrutura, construindo produtos que realmente possam ser usados, não apenas protótipos.\n'
    );
  if (nome === 'contato.txt') return `E-mail:   ${dados.email}\nLinkedIn: ${dados.linkedin}\nGitHub:   ${dados.github}\n`;
  if (c[0] === 'projetos') {
    const p = porSlug.get(c[2])!;
    return (
      `# ${p.titulo}\n\n${p.resumo}\n\n` +
      `Tipo:        ${p.tipo}\nSituação:    ${p.situacao}\n` +
      `Código:      ${{ aberto: 'aberto', publico: 'público', privado: 'privado (acesso sob pedido)', empresa: 'da empresa (feito no trabalho)' }[p.codigo]}\n` +
      `Tecnologias: ${p.stack.join(', ')}\n\nPara ver tudo: abrir ${p.slug}\n`
    );
  }
  return '<!-- parecia um blog -->\n';
}

function alvoDeCaminho(c: string[]): { nome: string; cmd: string } | null {
  if (!c.length) return null;
  if (c[0] === 'System')
    return c.length === 1 ? { nome: 'System', cmd: 'abrir:system' } : { nome: 'README_FINAL_FINAL_2.txt', cmd: 'abrir:readme-final' };
  if (c[0] === 'projetos') {
    if (c.length === 1) return { nome: 'Projetos', cmd: 'abrir:projetos' };
    if (c.length === 2 && ehPasta(c[1])) return { nome: PASTAS[c[1]], cmd: `abrir:${c[1]}` };
    const p = porSlug.get(c[2]);
    return p ? { nome: p.titulo, cmd: `projeto:${p.slug}` } : null;
  }
  const mapa: Record<string, { nome: string; cmd: string }> = {
    'LEIA-ME.txt': { nome: 'LEIA-ME.txt', cmd: 'abrir:leiame' },
    'sobre.txt': { nome: 'Sobre mim', cmd: 'abrir:sobre' },
    'contato.txt': { nome: 'Contato', cmd: 'abrir:contato' },
    '.lixeira': { nome: 'Lixeira', cmd: 'abrir:lixeira' },
  };
  return mapa[c[0]] ?? null;
}

function definirCwd(c: string[]) {
  cwd = c;
  cwdEl.textContent = caminhoTexto(c);
  const titulo = `${humano() ? 'humano' : 'guilherme'}@guios: ${caminhoTexto(c)}`;
  const j = janelas.get('terminal')!;
  j.el.dataset.titulo = titulo;
  $('.janela-titulo', j.el)!.textContent = titulo;
}

const appsTerminal: Record<string, string> = {
  projetos: 'projetos',
  explorador: 'projetos',
  pessoais: 'pessoais',
  'projetos pessoais': 'pessoais',
  profissionais: 'profissionais',
  'projetos profissionais': 'profissionais',
  trabalho: 'profissionais',
  sobre: 'sobre',
  contato: 'contato',
  correio: 'contato',
  terminal: 'terminal',
  leiame: 'leiame',
  'leia-me': 'leiame',
  lixeira: 'lixeira',
  paciencia: 'paciencia',
  minas: 'minas',
  'campo-minado': 'minas',
  'campo minado': 'minas',
  sudoku: 'sudoku',
  jogos: 'jogos',
};

function acharAlvo(arg: string): { nome: string; cmd: string } | null {
  const q = normalizar(arg.trim()).replace(/\/$/, '');
  if (!q) return null;
  const c = resolver(arg.trim());
  if (tipo(c)) return alvoDeCaminho(c!);
  if (appsTerminal[q]) return { nome: q, cmd: `abrir:${appsTerminal[q]}` };
  const p = dados.projetos.find((p) => p.slug.startsWith(q.replace(/\s+/g, '-')) || normalizar(p.titulo).includes(q));
  return p ? { nome: p.titulo, cmd: `projeto:${p.slug}` } : null;
}

function neofetch() {
  const cor = (c: string, t: string) => `<span class="${c}">${t}</span>`;
  const bloco = '███████';
  const arte = [
    `${cor('nf-1', '▄▄▄▄▄▄▄')} ${cor('nf-2', '▄▄▄▄▄▄▄')}`,
    `${cor('nf-1', bloco)} ${cor('nf-2', bloco)}`,
    `${cor('nf-1', bloco)} ${cor('nf-2', bloco)}`,
    `${cor('nf-1', '▀▀▀▀▀▀▀')} ${cor('nf-2', '▀▀▀▀▀▀▀')}`,
    `${cor('nf-3', '▄▄▄▄▄▄▄')} ${cor('nf-4', '▄▄▄▄▄▄▄')}`,
    `${cor('nf-3', bloco)} ${cor('nf-4', bloco)}`,
    `${cor('nf-3', bloco)} ${cor('nf-4', bloco)}`,
    `${cor('nf-3', '▀▀▀▀▀▀▀')} ${cor('nf-4', '▀▀▀▀▀▀▀')}`,
  ];
  const campo = (rotulo: string, valor: string) => `${cor('t-azul', rotulo)}: ${esc(valor)}`;
  const info = [
    `${cor('t-verde', 'guilherme')}@${cor('t-verde', 'guios')}`,
    '-----------------',
    campo('SO', 'GuiOs 26x.04p x86_64'),
    campo('Kernel', '6.11.0-guios'),
    campo('Ligado há', `${minutosLigado()} min`),
    campo('Pacotes', `${dados.projetos.length} (projetos)`),
    campo('Shell', 'bash 5.2'),
    campo('Tema', nomesEsquema[raiz.dataset.esquema ?? 'azul'] ?? 'Azul'),
    campo('CPU', 'TypeScript + Python'),
    campo('Local', 'Brasil'),
    '',
    ['nf-1', 'nf-2', 'nf-3', 'nf-4', 't-verde', 't-azul', 't-amarelo'].map((c) => cor(c, '███')).join(''),
  ];
  let html = '\n';
  for (let i = 0; i < Math.max(arte.length, info.length); i++) html += `  ${arte[i] ?? ' '.repeat(15)}   ${info[i] ?? ''}\n`;
  escreverHtml(`<span class="nf">${html}</span>\n`);
}

function top() {
  const n = dados.projetos.length;
  const ativo = (p: Projeto) => ['No ar', 'Em produção', 'Disponível'].includes(p.situacao);
  const rodando = dados.projetos.filter(ativo).length;
  escrever(
    `top - ${new Date().toLocaleTimeString('pt-BR')} ligado há ${minutosLigado()} min,  1 usuário,  carga média: 0,42 0,37 0,30\n` +
      `Tarefas: ${n} total, ${rodando} rodando, ${n - rodando} dormindo\n\n`,
  );
  escreverHtml('<span class="t-inverso">  PID USUÁRIO    %CPU %MEM S COMANDO              </span>\n');
  dados.projetos.forEach((p, i) => {
    const cpu = (((p.slug.length * 7.3 + i * 3.1) % 30) + (ativo(p) ? 9 : 0.4)).toFixed(1);
    const mem = (((p.stack.length * 1.7) % 9) + 1).toFixed(1);
    escrever(`${String(1000 + i * 137).padStart(5)} guilherme  ${cpu.padStart(5)} ${mem.padStart(4)} ${ativo(p) ? 'R' : 'S'} ${p.slug}\n`);
  });
  escrever('\n');
}

function apt(args: string[], root: boolean) {
  const [acao, pacote] = args;
  if (acao !== 'install' || !pacote) {
    escrever('Uso: apt install <pacote>\n\n');
    return;
  }
  if (!root) {
    escrever('E: Não foi possível abrir o arquivo de trava /var/lib/dpkg/lock - open (13: Permissão negada)\nE: Você é root?\n\n', 'erro');
    return;
  }
  escrever('Lendo listas de pacotes... Pronto\nConstruindo árvore de dependências... Pronto\n');
  const p = dados.projetos.find((p) => p.slug === normalizar(pacote) || p.slug.startsWith(normalizar(pacote)));
  if (p) escrever(`${p.slug} já é a versão mais nova (2026).\n0 pacotes atualizados, 0 pacotes novos instalados.\n\n`, 'ok');
  else escrever(`E: Impossível encontrar o pacote ${pacote}\n\n`, 'erro');
}

const AJUDA =
  'Comandos:\n' +
  '  ls, cd, pwd, cat      andar pelas pastas (comece com: cd projetos)\n' +
  '  abrir <nome>          abre um projeto, pasta ou arquivo (xdg-open também)\n' +
  '  neofetch              informações do sistema\n' +
  '  top                   os projetos como processos\n' +
  '  stack <tecnologia>    projetos que usam a tecnologia\n' +
  '  sobre, contato        quem é o Guilherme e como falar com ele\n' +
  '  tema <azul|oliva|prata|noir|auto>\n' +
  '  atividades            todas as janelas lado a lado\n' +
  '  tree                  todas as pastas de uma vez\n' +
  '  history, clear, exit  o de sempre\n\n';

const AJUDA_SECRETA =
  'Comandos secretos (só para humanos verificados):\n' +
  '  fortune               a frase do dia\n' +
  '  matrix                a chuva verde (qualquer tecla para)\n' +
  '  cowsay <texto>        o agente diz o que você escrever\n' +
  '  sl                    para quem digita ls errado\n' +
  '  hack                  invadir o mainframe (boa sorte)\n' +
  '  ping guilherme        ver se ele responde\n' +
  '  cafe                  pedir um café\n' +
  '  git blame             descobrir o culpado\n' +
  '  vim                   entrar (sair é outra história)\n' +
  '  yes <texto>           repetir até cansar\n' +
  '  xyzzy                 uma palavra mágica\n' +
  '  42                    a resposta\n\n';

// Para quem não abriu o cofre, estes comandos simplesmente não existem.
const COMANDOS_SECRETOS = new Set([
  'matrix', 'cowsay', 'fortune', 'sl', 'hack', 'hacker', 'hackear', 'ping', 'cafe', 'coffee', 'brew', 'vim', 'vi', '42', 'yes', 'xyzzy',
]);

/* Easter eggs do terminal (não aparecem no ajuda). */

let noVim = false;

// Escreve as linhas aos poucos, com o terminal travado, como se o sistema estivesse "pensando".
function digitarNoTerminal(partes: { texto: string; classe?: string; espera?: number }[]) {
  entrada.disabled = true;
  let i = 0;
  const proxima = () => {
    if (i >= partes.length) {
      entrada.disabled = false;
      entrada.focus({ preventScroll: true });
      return;
    }
    const p = partes[i++];
    escrever(p.texto, p.classe);
    terminal.scrollTop = terminal.scrollHeight;
    window.setTimeout(proxima, p.espera ?? 0);
  };
  proxima();
}

function sudo() {
  const senha = Array.from({ length: 8 }, () => ({ texto: '*', espera: 110 }));
  digitarNoTerminal([
    { texto: '[sudo] password for visitor:\n\n', espera: 500 },
    ...senha,
    { texto: '\n\n', espera: 450 },
    { texto: 'Desculpe, não vou entregar meus segredos tão facilmente.\n\n', classe: 't-amarelo' },
  ]);
}

function hack() {
  const barra = (n: number) => `[${'█'.repeat(n)}${'░'.repeat(10 - n)}] ${n * 10}%\n`;
  digitarNoTerminal([
    { texto: 'Iniciando invasão do mainframe...\n', classe: 't-verde', espera: 500 },
    ...[2, 4, 6, 8, 9].map((n) => ({ texto: barra(n), classe: 't-verde', espera: 350 })),
    { texto: 'Desviando o firewall com um clipe de papel...\n', classe: 't-verde', espera: 700 },
    { texto: 'ACESSO NEGADO.\n', classe: 'erro', espera: 300 },
    { texto: 'O único sistema aberto aqui é o portfólio do Guilherme: abrir projetos\n\n', classe: 't-azul' },
  ]);
}

function ping(alvo: string) {
  if (!normalizar(alvo).includes('guilherme')) {
    escrever(`ping: ${alvo || '(nada)'}: Nome ou serviço desconhecido. Tente: ping guilherme\n\n`, 'erro');
    return;
  }
  digitarNoTerminal([
    { texto: 'PING guilherme (127.0.0.1): 56 bytes de dados\n', espera: 400 },
    ...[0.42, 0.38, 0.4].map((ms, i) => ({ texto: `64 bytes de guilherme: icmp_seq=${i + 1} tempo=${String(ms).replace('.', ',')} ms\n`, espera: 600 })),
    { texto: '--- estatísticas do guilherme ---\n3 enviados, 3 recebidos, 0% de perda. Ele responde rápido.\n', espera: 300 },
    { texto: 'Para falar com ele de verdade: abrir contato\n\n', classe: 't-azul' },
  ]);
}

/* "claude" no terminal: uma abertura no estilo do Claude Code, sem tokens, que pede uma chave de
   API de 31.415.928.535 dígitos. Sai com /sair. */

let modoClaude = false;
let piadaClaude = 0;
let digitosChave = 0;
const DIGITOS_CHAVE = 31_415_928_535;
const milhar = (n: number) => n.toLocaleString('pt-BR');

const VERBOS_CLAUDE = ['Ponderando', 'Maquinando', 'Cogitando', 'Fermentando ideias', 'Consultando o pinguim', 'Contando tokens', 'Ruminando'];

const PIADAS_CLAUDE = [
  'Eu responderia, mas estou sem tokens. Enquanto isso, o Guilherme responde de graça: /contato',
  'Analisei a pergunta com 0 tokens. Conclusão: os projetos do Guilherme são ótimos. (Não precisei de tokens para isso.)',
  `Minha janela de contexto está vazia. A sua pode ter ${dados.projetos.length} projetos: /projetos`,
  'Erro 402: pagamento necessário. Aceito chave de API, café ou uma entrevista com o Guilherme.',
  'Posso alucinar uma resposta, mas o Guilherme prefere que eu não faça isso no portfólio dele.',
  'Pensei muito e escrevi um código lindo. Pena que ele mora num lugar sem tokens.',
];

// A caixa de boas-vindas, com as bordas alinhadas pelo tamanho de cada linha.
function caixaClaude() {
  const largura = 51;
  const linhas = ['* Bem-vindo ao Claude Code (edição GuiOs)!', '', '  /ajuda para ajuda, /sair para sair', '', '  cwd: /home/guilherme'];
  const meio = linhas.map((l) => `│ ${l.padEnd(largura - 1)}│`).join('\n');
  const negrito = meio.replace('* Bem', '<b>*</b> Bem').replace('Claude Code', '<b>Claude Code</b>');
  return `<span class="t-claude">╭${'─'.repeat(largura)}╮\n${negrito}\n╰${'─'.repeat(largura)}╯</span>\n\n`;
}

function abrirClaude() {
  modoClaude = true;
  digitosChave = 0;
  saida.textContent = '';
  terminal.classList.add('modo-claude');
  escreverHtml(
    caixaClaude() +
      ' <span class="t-fraco">※ Dica: eu já li o portfólio inteiro do Guilherme. Você ainda não.</span>\n\n' +
      ' <span class="t-amarelo">⚠ Tokens esgotados.</span>\n' +
      `   Para liberar, digite sua chave de API: <b>${milhar(DIGITOS_CHAVE)}</b> números.\n` +
      '   <span class="t-fraco">(Sim, parece o pi. Não, não tem desconto. Sim, eu conto um por um.)</span>\n\n',
  );
  terminal.scrollTop = terminal.scrollHeight;
}

function sairClaude() {
  modoClaude = false;
  terminal.classList.remove('modo-claude');
  escrever('Até logo! Sem tokens não deu para ajudar, mas os projetos do Guilherme continuam aqui: abrir projetos\n\n', 't-claude');
}

function rodarClaude(linha: string) {
  const t = linha.trim();
  const c = normalizar(t);
  if (!t) return;
  if (['/sair', '/exit', '/quit', 'sair', 'exit', 'quit'].includes(c)) {
    sairClaude();
    return;
  }
  if (c === '/ajuda' || c === '/help') {
    escrever(
      '  /chave      quanto falta da chave de API\n' +
        '  /projetos   abre os projetos do Guilherme (esse funciona sem tokens)\n' +
        '  /contato    fala com o Guilherme (também sem tokens)\n' +
        '  /sair       volta para o terminal\n\n',
    );
    return;
  }
  if (c === '/projetos') {
    escrever('Abrindo os projetos. Esse é por minha conta.\n\n', 't-claude');
    executar('abrir:projetos');
    return;
  }
  if (c === '/contato') {
    escrever('Abrindo o contato. Ele responde mais rápido que eu, hoje.\n\n', 't-claude');
    executar('abrir:contato');
    return;
  }
  const soDigitos = t.replace(/[\s.,-]/g, '');
  if (c === '/chave' || /^\d+$/.test(soDigitos)) {
    if (c !== '/chave') {
      const pi = digitosChave === 0 && soDigitos.startsWith('314159');
      digitosChave += soDigitos.length;
      if (pi) escrever('Começou pelo pi. Respeito.\n', 't-claude');
    }
    const faltam = Math.max(0, DIGITOS_CHAVE - digitosChave);
    // 5 dígitos por segundo, sem dormir nem piscar.
    const anos = Math.round(faltam / 5 / 31_536_000);
    if (!faltam) escrever('Chave completa. Infelizmente, ela expirou enquanto você digitava.\n\n', 't-amarelo');
    else
      escrever(
        `Chave recebida: ${milhar(digitosChave)} de ${milhar(DIGITOS_CHAVE)} dígitos.\n` +
          `Faltam ${milhar(faltam)}. No seu ritmo, termina em uns ${milhar(anos)} anos.\n` +
          'Sugestão: enquanto isso, veja os projetos. /projetos\n\n',
        't-amarelo',
      );
    return;
  }
  const verbo = sortear(VERBOS_CLAUDE);
  const piada = PIADAS_CLAUDE[piadaClaude++ % PIADAS_CLAUDE.length];
  digitarNoTerminal([
    { texto: `✻ ${verbo}…\n`, classe: 't-claude', espera: 900 },
    { texto: `⏺ ${piada}\n\n` },
  ]);
}

function rodar(linha: string) {
  if (modoClaude) {
    rodarClaude(linha);
    return;
  }
  if (noVim) {
    if ([':q', ':q!', ':wq', ':x'].includes(linha.trim())) {
      noVim = false;
      escrever('Você saiu do vim. Pouca gente consegue. Isso merece um portfólio: abrir projetos\n\n', 't-verde');
    } else escrever(`E492: Não é um comando do editor: ${linha}   (Dica: :q)\n`, 'erro');
    return;
  }
  const [cmd, ...args] = linha.split(/\s+/);
  const arg = args.join(' ');
  if (COMANDOS_SECRETOS.has(normalizar(cmd)) && !humano()) {
    escrever(`bash: ${cmd}: comando não encontrado\n`, 'erro');
    return;
  }
  switch (normalizar(cmd)) {
    case 'ajuda':
    case 'help':
    case '?':
      escrever(AJUDA);
      if (humano()) escrever(AJUDA_SECRETA, 't-amarelo');
      break;
    case 'cowsay':
    case 'fortune':
    case 'sl':
      if (cmd === 'cowsay') cowsay(arg);
      else if (cmd === 'fortune') fortune();
      else sl();
      break;
    case 'aceitar':
      escrever('Missão aceita. Abrindo o cofre...\n\n', 'ok');
      abrirCofre();
      break;
    case 'ls':
    case 'dir':
    case 'll': {
      const flags = args.filter((a) => a.startsWith('-')).join('');
      const alvo = args.find((a) => !a.startsWith('-')) ?? '';
      const c = resolver(alvo);
      const t = tipo(c);
      if (!t) escrever(`ls: não foi possível acessar '${alvo}': Arquivo ou diretório inexistente\n`, 'erro');
      else if (t === 'arq') escrever(`${alvo}\n`);
      else {
        const itens = listar(c!, flags.includes('a') || cmd === 'll');
        escreverHtml(`${itens.map((i) => (i.dir ? `<b class="t-azul">${esc(i.nome)}</b>` : esc(i.nome))).join('  ')}\n`);
      }
      break;
    }
    case 'projetos':
      for (const id of idsPastas) {
        escrever(`${PASTAS[id]}\n`, 't-azul');
        for (const p of daPasta(id)) escrever(`  ${p.slug.padEnd(24)}${p.tipo}\n`);
        escrever('\n');
      }
      escrever(`  ${dados.projetos.length} projetos. Use: abrir <nome>\n\n`, 'destaque');
      break;
    case 'cd': {
      const c = resolver(arg || '~');
      const t = tipo(c);
      if (t === 'dir') definirCwd(c!);
      else if (t === 'arq') escrever(`bash: cd: ${arg}: Não é um diretório\n`, 'erro');
      else escrever(`bash: cd: ${arg}: Arquivo ou diretório inexistente\n`, 'erro');
      break;
    }
    case 'pwd':
      escrever(`/home/guilherme${cwd.length ? `/${cwd.join('/')}` : ''}\n`);
      break;
    case 'cat':
    case 'less':
    case 'more': {
      if (!arg) {
        escrever(`${cmd}: falta um operando\n`, 'erro');
        break;
      }
      const c = resolver(arg);
      const t = tipo(c);
      if (t === 'arq') escrever(lerArquivo(c!));
      else if (t === 'dir') escrever(`${cmd}: ${arg}: É um diretório\n`, 'erro');
      else escrever(`${cmd}: ${arg}: Arquivo ou diretório inexistente\n`, 'erro');
      break;
    }
    case 'abrir':
    case 'open':
    case 'xdg-open':
    case 'start': {
      const alvo = acharAlvo(arg || '.');
      if (!alvo) escrever(`Não encontrei "${arg}". Digite projetos para ver a lista.\n\n`, 'erro');
      else {
        escrever(`Abrindo ${alvo.nome}...\n\n`, 'ok');
        executar(alvo.cmd);
      }
      break;
    }
    case 'neofetch':
    case 'screenfetch':
    case 'fastfetch':
      neofetch();
      break;
    case 'top':
    case 'htop':
    case 'ps':
      top();
      break;
    case 'stack': {
      const q = normalizar(arg);
      if (!q) {
        escrever('Uso: stack <tecnologia>   (ex.: stack python)\n\n');
        break;
      }
      const achados = dados.projetos.filter((p) => p.stack.some((s) => normalizar(s).includes(q)));
      if (!achados.length) escrever(`Nenhum projeto usa "${arg}".\n\n`, 'erro');
      else {
        for (const p of achados) escrever(`  ${p.titulo.padEnd(22)}${p.stack.filter((s) => normalizar(s).includes(q)).join(', ')}\n`);
        escrever('\n');
      }
      break;
    }
    case 'whoami':
      escrever('guilherme\n');
      break;
    case 'claude':
      abrirClaude();
      break;
    case 'paciencia':
    case 'solitaire':
    case 'sol':
      escrever('Abrindo a Paciência...\n\n', 'ok');
      executar('abrir:paciencia');
      break;
    case 'minas':
    case 'campo-minado':
    case 'winmine':
    case 'minesweeper':
      escrever('Abrindo o Campo Minado...\n\n', 'ok');
      executar('abrir:minas');
      break;
    case 'sudoku':
      escrever('Abrindo o Sudoku...\n\n', 'ok');
      executar('abrir:sudoku');
      break;
    case 'jogos':
      executar('abrir:jogos');
      break;
    case 'agente':
    case 'missao':
    case 'pinguim':
      escrever(
        '╔══════════════ CONFIDENCIAL ══════════════╗\n' +
          '  Agente:   Pinguim (codinome Kernel)\n' +
          '  Missão:   abrir o cofre e provar que você é humano\n' +
          '  Situação: infiltrado desde 2026\n' +
          '  Disfarce: caixa de papelão (testada e aprovada)\n' +
          '╚══════════════════════════════════════════╝\n' +
          (humano() ? 'Missão cumprida. Agora vá ver o portfólio: abrir projetos\n\n' : 'Para aceitar a missão: digite aceitar\n\n'),
        't-amarelo',
      );
      break;
    case 'whereis':
    case 'which':
      escrever(normalizar(arg) === 'pinguim' ? 'pinguim: informação confidencial\n' : `${arg}: /usr/bin/${arg}\n`);
      break;
    case 'sobre':
      escrever(`${lerArquivo(['sobre.txt'])}\n`);
      break;
    case 'contato':
      escrever(`${lerArquivo(['contato.txt'])}\n`);
      break;
    case 'tema': {
      const v = normalizar(arg);
      if (!['azul', 'oliva', 'prata', 'noir', 'auto'].includes(v)) escrever('Uso: tema <azul|oliva|prata|noir|auto>\n\n', 'erro');
      else {
        executar(`esquema:${v}`);
        escrever(`Esquema ${v} aplicado.\n\n`, 'ok');
      }
      break;
    }
    case 'atividades':
    case 'mc':
      entrarMc();
      break;
    case 'uname':
      escrever(args.includes('-a') ? 'Linux guios 6.11.0-guios #2026 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux\n' : 'Linux\n');
      break;
    case 'data':
    case 'date':
      escrever(`${new Date().toLocaleString('pt-BR')}\n`);
      break;
    case 'echo':
      escrever(`${arg}\n`);
      break;
    case 'history':
      [...historico].reverse().forEach((h, i) => escrever(`${String(i + 1).padStart(5)}  ${h}\n`));
      break;
    case 'man':
      escrever(`Não há entrada de manual para ${arg || 'isso'}. Tente: ajuda\n`);
      break;
    case 'apt':
    case 'apt-get':
      apt(args, false);
      break;
    case 'sudo':
      if (normalizar(arg) === 'make me a sandwich') escrever('Ok. 🥪\n\n', 'ok');
      else sudo();
      break;
    case 'make':
      if (normalizar(arg) === 'me a sandwich') escrever('make: Faça você mesmo.\n', 'erro');
      else escrever('make: *** Nenhum alvo indicado e nenhum makefile encontrado.  Pare.\n', 'erro');
      break;
    case 'contratar':
    case 'contrate':
    case 'hire':
      contratar();
      break;
    case 'kill':
    case 'killall':
    case 'pkill': {
      const alvoKill = normalizar(args.filter((a) => !a.startsWith('-')).join(' '));
      if (/pinguim|kernel|agente/.test(alvoKill)) matarPinguim();
      else escrever(`${cmd}: (${alvoKill || '?'}) - Operação não permitida\n`, 'erro');
      break;
    }
    case 'shutdown':
    case 'poweroff':
    case 'halt':
    case 'reboot':
      escrever(`\nMensagem de guilherme@guios para todos:\nO sistema vai ${cmd === 'reboot' ? 'reiniciar' : 'desligar'} AGORA!\n\n`, 't-amarelo');
      window.setTimeout(() => executar(cmd === 'reboot' ? 'reiniciar' : 'desligar'), 700);
      break;
    case 'tree':
      tree();
      break;
    case 'yes':
      yes(arg);
      break;
    case 'xyzzy':
      escrever('Nada acontece.\n', 't-amarelo');
      escrever('(Uma voz cavernosa sussurra: "abra o Campo Minado, digite xyzzy lá e aperte Shift+Enter. Depois, olhe o canto de cima da tela.")\n\n', 't-fraco');
      break;
    case 'vim':
    case 'vi':
      noVim = true;
      escrever('~\n~\n~\n"portfolio.txt" [somente leitura]\n', 't-azul');
      escrever('Você entrou no vim. Boa sorte para sair.\n', 't-amarelo');
      break;
    case 'cafe':
    case 'coffee':
    case 'brew':
      escrever('Erro 418: eu sou um bule de chá.\nCafé de verdade, só numa conversa com o Guilherme: abrir contato\n\n', 't-amarelo');
      break;
    case 'ping':
      ping(arg);
      break;
    case 'hack':
    case 'hacker':
    case 'hackear':
      hack();
      break;
    case 'rm': {
      const alvoRm = args.filter((a) => !a.startsWith('-')).join(' ');
      const c = resolver(alvoRm);
      if (normalizar(alvoRm).includes('system32')) telaAzul();
      else if (c && c[0] === 'projetos' && alvoRm)
        escrever(`rm: não foi possível remover '${c[c.length - 1]}': o arquivo está em uso por um recrutador.\n`, 'erro');
      else if (arg.includes('-rf')) escrever('rm: nada foi apagado. Aqui é um portfólio.\n', 'erro');
      else escrever(`rm: não foi possível remover '${alvoRm}': Permissão negada\n`, 'erro');
      break;
    }
    case 'format':
      if (normalizar(arg).includes('c:')) telaAzul();
      else escrever('Uso: format c:   (ninguém recomenda)\n', 'erro');
      break;
    case 'del':
      if (normalizar(arg).includes('system32')) telaAzul();
      else escrever('del: esse comando é de outro sistema. Por aqui, é rm.\n', 'erro');
      break;
    case 'matrix':
      matrix();
      break;
    case 'git':
      if (args[0] === 'blame' && humano()) escrever('Tudo culpa do Guilherme. Inclusive as coisas boas.\n\n', 't-amarelo');
      else if (args[0] === 'status') escrever('No ramo main\nnada a commitar, portfólio limpo\n\n');
      else escrever('git: o repositório é privado, mas o portfólio é público: abrir projetos\n\n');
      break;
    case '42':
      escrever('A resposta para a vida, o universo e tudo mais. E um bom café com o Guilherme.\n\n', 't-amarelo');
      break;
    case 'limpar':
    case 'cls':
    case 'clear':
      saida.textContent = '';
      break;
    case 'sair':
    case 'exit':
    case 'logout':
      definirCwd([]);
      fechar('terminal');
      break;
    default:
      escrever(`bash: ${cmd}: comando não encontrado\n`, 'erro');
  }
}

let ajudaMostrada = false;

// Na primeira vez que o terminal abre, a lista de comandos já aparece.
function mostrarAjudaInicial() {
  if (ajudaMostrada) return;
  ajudaMostrada = true;
  rodarComEco('ajuda');
}

function rodarComEco(linha: string) {
  escreverHtml(`${promptHtml()}${esc(linha)}\n`);
  if (linha.trim()) {
    historico.unshift(linha);
    posHistorico = -1;
    rodar(linha.trim());
  }
  terminal.scrollTop = terminal.scrollHeight;
}

formTerminal.addEventListener('submit', (e) => {
  e.preventDefault();
  const linha = entrada.value;
  entrada.value = '';
  rodarComEco(linha);
});

const COMANDOS = [
  'ajuda', 'abrir', 'apt', 'atividades', 'cat', 'cd', 'clear', 'contato', 'date', 'echo', 'exit', 'history',
  'ls', 'man', 'neofetch', 'pwd', 'sobre', 'stack', 'sudo', 'tema', 'top', 'tree', 'uname', 'whoami', 'xdg-open',
];

// Tab completa o comando ou o caminho, como no bash. Com várias opções, lista todas.
function completar() {
  const v = entrada.value;
  const partes = v.split(/\s+/);
  const ultimo = partes[partes.length - 1];
  let opcoes: string[];
  let prefixo: string;
  if (partes.length === 1) {
    prefixo = '';
    opcoes = COMANDOS.filter((c) => c.startsWith(ultimo)).map((c) => `${c} `);
  } else {
    const corte = ultimo.lastIndexOf('/');
    prefixo = ultimo.slice(0, corte + 1);
    const inicio = ultimo.slice(corte + 1);
    const base = resolver(prefixo || '.');
    opcoes = tipo(base) === 'dir' ? listar(base!, inicio.length > 0).filter((i) => i.nome.startsWith(inicio)).map((i) => (i.dir ? `${i.nome}/` : `${i.nome} `)) : [];
    if (!opcoes.length && /^(abrir|open|xdg-open|start)$/.test(partes[0]))
      opcoes = dados.projetos.map((p) => `${p.slug} `).filter((s) => s.startsWith(ultimo));
  }
  if (opcoes.length === 1) {
    partes[partes.length - 1] = prefixo + opcoes[0];
    entrada.value = partes.join(' ');
  } else if (opcoes.length > 1) {
    escreverHtml(`${promptHtml()}${esc(v)}\n`);
    escrever(`${opcoes.map((o) => o.trim()).join('  ')}\n`);
    terminal.scrollTop = terminal.scrollHeight;
  }
}

entrada.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    posHistorico = limitarNum(posHistorico + (e.key === 'ArrowUp' ? 1 : -1), -1, historico.length - 1);
    entrada.value = posHistorico < 0 ? '' : historico[posHistorico];
  } else if (e.key === 'Tab') {
    e.preventDefault();
    completar();
  } else if (e.key === 'l' && e.ctrlKey) {
    e.preventDefault();
    saida.textContent = '';
  }
});

terminal.addEventListener('click', () => {
  if (!getSelection()?.toString()) entrada.focus({ preventScroll: true });
});

/* ============================================================
   O agente: um pinguim infiltrado que espia de trás das janelas e das pastas da área de
   trabalho. Se o mouse chega perto, ele some; alguns segundos depois volta, com uma missão.
   Também aparece em momentos oportunos, como aquele assistente que ninguém chamou.
   ============================================================ */

const pinguim = $<HTMLButtonElement>('[data-pinguim]')!;
const balaoPg = $('[data-pg-balao]')!;
const textoPg = $('[data-pg-texto]', balaoPg)!;
const opcoesPg = $('[data-pg-opcoes]', balaoPg)!;

const sortear = <T,>(lista: T[]): T => lista[Math.floor(Math.random() * lista.length)];

type Lado = 'topo' | 'direita' | 'esquerda' | 'pasta';
interface Esconderijo {
  x: number;
  y: number;
  lado: Lado;
  alvo: HTMLElement;
  r: DOMRect;
}
interface OpcaoPg {
  rotulo: string;
  acao: () => void;
}

let estadoPg: 'oculto' | 'espiando' | 'falando' = 'oculto';
let esconderijo: Esconderijo | null = null;
let ultimaAparicao = Date.now() - 22_000; // a primeira espiada vem uns 12 segundos depois de entrar
let ultimaAtividade = Date.now();
let voltaAgendada = 0;
let timerFalaPg = 0;
const INTERVALO_PG = 34_000;

const pinguimPode = () =>
  !movel.matches && protetorEl.hidden && telaAzulEl.hidden && bootEl.hidden && desligarEl.hidden && desligadaEl.hidden && !mcAtivo && buscaEl.hidden && !espiado;

// Um ponto está "livre" quando nada além do papel de parede aparece ali.
function livre(x: number, y: number) {
  if (x < 4 || y < MENU_H + 4 || x > innerWidth - 4 || y > innerHeight - DOCK_H) return false;
  const el = document.elementFromPoint(x, y);
  return !!el && (!!el.closest('.papel') || el === os || el === document.body);
}

function esconderijos(so?: HTMLElement | null): Esconderijo[] {
  const lista: Esconderijo[] = [];
  for (const j of visiveis()) {
    if (j.max || (so && j.el !== so)) continue;
    const r = j.el.getBoundingClientRect();
    for (const fx of [0.25, 0.5, 0.75]) {
      const x = r.left + r.width * fx - 17;
      if (livre(x + 17, r.top - 12) && livre(x + 6, r.top - 20)) lista.push({ x, y: r.top - 26, lado: 'topo', alvo: j.el, r });
    }
    for (const fy of [0.3, 0.65]) {
      const y = r.top + r.height * fy - 20;
      if (livre(r.right + 10, y + 12) && livre(r.right + 24, y + 30)) lista.push({ x: r.right - 34, y, lado: 'direita', alvo: j.el, r });
      if (livre(r.left - 10, y + 12) && livre(r.left - 24, y + 30)) lista.push({ x: r.left, y, lado: 'esquerda', alvo: j.el, r });
    }
  }
  if (!so)
    for (const ic of $$('.icone-mesa')) {
      const caixa = $('.ic-box', ic)!.getBoundingClientRect();
      const visivel = document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2)?.closest('.icone-mesa') === ic;
      // Ao lado do desenho da pasta, o botão do ícone é transparente: conta como livre.
      const lado = document.elementFromPoint(caixa.right + 14, caixa.bottom - 22);
      const descoberto = !!lado && !lado.closest('.janela, .dock, .barra-menu') && [null, ic].includes(lado.closest('.icone-mesa'));
      if (visivel && descoberto)
        lista.push({ x: caixa.left + (caixa.width - 34) / 2, y: caixa.bottom - 38, lado: 'pasta', alvo: $('.ic-box', ic)!, r: caixa });
    }
  return lista;
}

// Três posições para cada esconderijo: escondido, espiando e inteiro (para conversar).
function poses(lado: Lado) {
  switch (lado) {
    case 'topo':
      return { fora: 'translateY(32px)', espia: 'translateY(13px)', inteiro: 'translateY(0)' };
    case 'direita':
      return { fora: 'translateX(0)', espia: 'translateX(15px) rotate(13deg)', inteiro: 'translateX(31px) rotate(4deg)' };
    case 'esquerda':
      return { fora: 'translateX(0)', espia: 'translateX(-15px) rotate(-13deg)', inteiro: 'translateX(-31px) rotate(-4deg)' };
    case 'pasta':
      return { fora: 'translateX(0)', espia: 'translateX(19px) rotate(12deg)', inteiro: 'translateX(34px) rotate(3deg)' };
  }
}

function moverPg(para: string, ms: number) {
  const de = getComputedStyle(pinguim).transform;
  pinguim.style.transform = para;
  if (!semMovimento() && de && de !== 'none')
    pinguim.animate([{ transform: de }, { transform: para }], { duration: ms, easing: 'cubic-bezier(.3,.7,.3,1)' });
}

function aparecer(e: Esconderijo, modo: 'espia' | 'inteiro') {
  window.clearTimeout(voltaAgendada);
  voltaAgendada = 0;
  esconderijo = e;
  ultimaAparicao = Date.now();
  const p = poses(e.lado);
  pinguim.style.left = `${e.x}px`;
  pinguim.style.top = `${e.y}px`;
  pinguim.style.transform = p.fora;
  pinguim.hidden = false;
  void pinguim.offsetWidth;
  moverPg(p[modo], modo === 'espia' ? 600 : 420);
  estadoPg = modo === 'espia' ? 'espiando' : 'falando';
  pinguim.classList.toggle('acenando', modo === 'inteiro');
}

function esconderPinguim(rapido = false) {
  window.clearTimeout(timerFalaPg);
  balaoPg.hidden = true;
  pinguim.classList.remove('acenando');
  if (!esconderijo || pinguim.hidden) {
    estadoPg = 'oculto';
    return;
  }
  moverPg(poses(esconderijo.lado).fora, rapido ? 150 : 380);
  estadoPg = 'oculto';
  window.setTimeout(() => {
    if (estadoPg === 'oculto') pinguim.hidden = true;
  }, rapido ? 160 : 400);
}

function falar(texto: string, opcoes: OpcaoPg[] = [], ms = 14_000) {
  textoPg.textContent = texto;
  opcoesPg.replaceChildren(
    ...opcoes.map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pg-opcao';
      b.textContent = o.rotulo;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        o.acao();
      });
      return b;
    }),
  );
  balaoPg.hidden = false;
  posicionarBalao();
  window.clearTimeout(timerFalaPg);
  timerFalaPg = window.setTimeout(() => esconderPinguim(), ms);
}

// O balão fica em cima do pinguim (ou embaixo, se não couber), com a ponta apontando para ele.
function posicionarBalao() {
  const p = pinguim.getBoundingClientRect();
  const centro = p.left + p.width / 2;
  const largura = balaoPg.offsetWidth;
  const altura = balaoPg.offsetHeight;
  const left = limitarNum(centro - 34, 8, innerWidth - largura - 8);
  let top = p.top - altura - 14;
  const abaixo = top < MENU_H + 6;
  if (abaixo) top = p.bottom + 14;
  balaoPg.classList.toggle('abaixo', abaixo);
  balaoPg.style.left = `${left}px`;
  balaoPg.style.top = `${top}px`;
  balaoPg.style.setProperty('--cauda', `${limitarNum(centro - left, 16, largura - 16)}px`);
}

const opcoesMissao = (): OpcaoPg[] => [
  {
    rotulo: 'Ver a missão',
    acao: () => {
      esconderPinguim(true);
      mostrarMissao();
    },
  },
  { rotulo: 'Agora não', acao: () => falar('Tudo bem. Eu espero. (Não vou esperar.)', [], 2600) },
];

function falarMissao(abertura: string) {
  if (humano())
    falar(`${abertura} Missão cumprida, humano. Já espionou os ${dados.projetos.length} projetos?`, [
      { rotulo: 'Abrir os projetos', acao: () => (esconderPinguim(true), abrir('projetos')) },
      { rotulo: 'Já vi tudo', acao: () => falar('Mentira. Mas eu respeito.', [], 2600) },
    ]);
  else falar(`${abertura} Tenho uma missão para você.`, opcoesMissao());
}

// Mouse perto de quem está espiando: ele some e volta daqui a pouco, agora para conversar.
document.addEventListener('pointermove', (ev) => {
  ultimaAtividade = Date.now();
  if (estadoPg !== 'espiando' || ev.pointerType !== 'mouse') return;
  const r = pinguim.getBoundingClientRect();
  if (Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2)) > 110) return;
  const onde = esconderijo;
  esconderPinguim(true);
  voltaAgendada = window.setTimeout(() => voltarComMissao(onde), 3000 + Math.random() * 2000);
});
document.addEventListener('keydown', () => (ultimaAtividade = Date.now()), true);

function voltarComMissao(onde: Esconderijo | null) {
  voltaAgendada = 0;
  if (!pinguimPode() || estadoPg !== 'oculto') return;
  const opcoes = esconderijos();
  const mesmo = onde && opcoes.find((e) => e.alvo === onde.alvo && e.lado === onde.lado);
  const e = mesmo || (opcoes.length ? sortear(opcoes) : null);
  if (!e) return;
  aparecer(e, 'inteiro');
  window.setTimeout(() => falarMissao('Psiu!'), semMovimento() ? 0 : 440);
}

pinguim.addEventListener('click', (ev) => {
  ev.stopPropagation();
  if (estadoPg === 'espiando' && esconderijo) {
    window.clearTimeout(voltaAgendada);
    moverPg(poses(esconderijo.lado).inteiro, 300);
    estadoPg = 'falando';
    pinguim.classList.add('acenando');
    window.setTimeout(() => falarMissao('Ei! Você me achou.'), 320);
  } else if (estadoPg === 'falando') {
    esconderPinguim(true);
    if (humano()) abrir('projetos');
    else mostrarMissao();
  }
});

// De tempos em tempos, quando a pessoa para um pouco, ele espia de algum canto.
window.setInterval(() => {
  if (esconderijo && estadoPg !== 'oculto') {
    // Se a janela onde ele estava se mexeu ou fechou, ele vai embora.
    const r = esconderijo.alvo.getBoundingClientRect();
    if (!esconderijo.alvo.getClientRects().length || Math.abs(r.left - esconderijo.r.left) + Math.abs(r.top - esconderijo.r.top) > 2)
      esconderPinguim(true);
    return;
  }
  if (estadoPg !== 'oculto' || voltaAgendada || !pinguimPode()) return;
  const agora = Date.now();
  if (agora - ultimaAparicao < INTERVALO_PG || agora - ultimaAtividade < 4000) return;
  const opcoes = esconderijos();
  if (!opcoes.length) return;
  aparecer(sortear(opcoes), 'espia');
  timerFalaPg = window.setTimeout(() => {
    if (estadoPg === 'espiando') esconderPinguim();
  }, 9000);
}, 1500);

/* Dicas nos momentos oportunos, cada uma uma vez por visita. */

const dicasVistas = new Set<string>(JSON.parse(sessao.ler('os.dicas') || '[]'));

function dica(chave: string, alvo: HTMLElement | null, texto: string, opcoes: OpcaoPg[]) {
  if (dicasVistas.has(chave) || !pinguimPode()) return;
  // A fala de quem viu todos os projetos leva ao contato: essa pode passar na frente.
  if (estadoPg === 'falando' && Date.now() - ultimaDicaEm < 10_000 && chave !== 'todos') return;
  if (estadoPg !== 'oculto') esconderPinguim(true);
  const perto = alvo ? esconderijos(alvo) : [];
  const todos = perto.length ? perto : esconderijos();
  if (!todos.length) return;
  dicasVistas.add(chave);
  sessao.gravar('os.dicas', JSON.stringify([...dicasVistas]));
  ultimaDicaEm = Date.now();
  window.setTimeout(
    () => {
      aparecer(sortear(todos), 'inteiro');
      window.setTimeout(() => falar(texto, opcoes, 16_000), semMovimento() ? 0 : 440);
    },
    estadoPg === 'oculto' && pinguim.hidden ? 0 : 200,
  );
}

function preencherEmail(assuntoNovo: string, texto: string) {
  abrir('contato', itemDock('contato'));
  const assunto = $<HTMLInputElement>('#correio-assunto');
  const msg = $<HTMLTextAreaElement>('#correio-msg');
  if (assunto) assunto.value = assuntoNovo;
  if (msg && !msg.value.trim()) msg.value = texto;
  msg?.focus({ preventScroll: true });
}

function aoAbrirJanelaPg(id: string) {
  const jogo = id === 'paciencia' || id === 'minas' || id === 'sudoku';
  const atraso = id === 'contato' ? 5000 : id === 'terminal' ? 3500 : id === 'lixeira' ? 2500 : jogo ? 7000 : id.startsWith('projeto-') ? 12_000 : 0;
  if (!atraso) return;
  window.setTimeout(() => {
    const j = janelas.get(id);
    if (!j?.aberta || j.min || ativa !== id) return;
    if (id.startsWith('projeto-') && recemFalou()) return;
    if (id === 'contato')
      dica('contato', j.el, 'Parece que você está escrevendo um e-mail. Quer ajuda?', [
        {
          rotulo: 'Sim, me ajuda',
          acao: () => {
            preencherEmail(
              'Vi seu portfólio',
              'Olá, Guilherme! Vi seu portfólio (e um pinguim de óculos escuros) e gostaria de conversar sobre uma oportunidade.',
            );
            falar('Pronto. Agora é só enviar. De nada.', [], 3500);
          },
        },
        { rotulo: 'Sei escrever, obrigado', acao: () => falar('Justo. Mas eu escrevo mais rápido.', [], 3000) },
      ]);
    else if (id === 'terminal' && !humano())
      dica('terminal', j.el, 'Parece que você está tentando usar o terminal. Quer privilégios de ser humano?', [
        {
          rotulo: 'Quero!',
          acao: () => {
            esconderPinguim(true);
            mostrarMissao();
          },
        },
        { rotulo: 'Sou um robô', acao: () => falar('Eu sabia. Bip bop.', [], 2600) },
      ]);
    else if (jogo)
      dica('jogos', j.el, 'Parece que você está jogando em vez de ver o portfólio. Eu não conto para ninguém.', [
        { rotulo: 'Valeu', acao: () => esconderPinguim() },
        { rotulo: 'Ver os projetos', acao: () => (esconderPinguim(true), abrir('projetos')) },
      ]);
    else if (id === 'lixeira')
      dica('lixeira', j.el, 'Parece que você está mexendo no lixo. Eu também: achei um blog aí dentro.', [
        { rotulo: 'Haha', acao: () => esconderPinguim() },
      ]);
    else if (id.startsWith('projeto-')) {
      const p = porSlug.get(id.slice('projeto-'.length));
      if (p)
        dica('projeto', j.el, `Parece que você está lendo sobre o projeto ${p.titulo}. Quer que eu chame o autor?`, [
          {
            rotulo: 'Chama!',
            acao: () => {
              esconderPinguim(true);
              preencherEmail(`Sobre o projeto ${p.titulo}`, `Olá, Guilherme! Li sobre o ${p.titulo} e queria conversar.`);
            },
          },
          { rotulo: 'Só estou olhando', acao: () => falar('Tudo bem. Eu também só estou olhando. Para você.', [], 3000) },
        ]);
    }
  }, atraso);
}

/* Mais falas do agente, cada uma ligada a um momento do portfólio (uma vez por visita). */

let ultimaDicaEm = 0;
const recemFalou = () => Date.now() - ultimaDicaEm < 20_000;
const projetosVistos = new Set<string>(JSON.parse(sessao.ler('os.vistos') || '[]'));
let contatoJaAberto = false;
const arrastes = new Map<string, number>();
const chegouEm = Date.now();

const opcaoContato = (rotulo: string, assunto: string, texto: string): OpcaoPg => ({
  rotulo,
  acao: () => {
    esconderPinguim(true);
    preencherEmail(assunto, texto);
  },
});

// 1. O filtro de projetos não achou nada.
let timerFiltro = 0;
function filtroVazio(ex: Explorador, termo: string) {
  window.clearTimeout(timerFiltro);
  if (termo.length < 3) return;
  timerFiltro = window.setTimeout(() => {
    if (itensVisiveis(ex).length) return;
    // Pode estar na outra pasta: aí o agente aponta, em vez de dizer que não existe.
    const q = normalizar(termo);
    const outra = exploradores.find((e) => $$('.pr-item', e.lista).some((it) => normalizar(it.dataset.texto ?? '').includes(q)));
    if (outra) {
      dica(`filtro-${outra.pasta}`, janelas.get(ex.pasta)!.el, `Aqui não tem, mas achei na pasta ${PASTAS[outra.pasta]}.`, [
        {
          rotulo: 'Abrir a outra pasta',
          acao: () => {
            esconderPinguim(true);
            const campo = $<HTMLInputElement>('[data-filtro]', outra.el)!;
            campo.value = termo;
            campo.dispatchEvent(new Event('input'));
            abrir(outra.pasta);
          },
        },
      ]);
      return;
    }
    dica('filtro', janelas.get(ex.pasta)!.el, 'Procurei em todas as pastas. Esse projeto ainda não existe… mas o Guilherme pode fazer um.', [
      opcaoContato('Pedir esse projeto', `Ideia de projeto: ${termo}`, `Olá, Guilherme! Procurei por "${termo}" no seu portfólio e não achei. Topa conversar sobre isso?`),
      { rotulo: 'Só estava testando', acao: () => falar('Eu também testo tudo. Por isso me chamam de agente.', [], 3000) },
    ]);
  }, 1300);
}

// 2, 3, 6, 7 e 8: o que acontece ao abrir uma janela.
function falasAoAbrir(id: string) {
  if (id === 'contato') contatoJaAberto = true;

  window.setTimeout(() => {
    if (visiveis().length > 5)
      dica('janelas', null, 'Uau, quantas janelas. Você está fazendo uma auditoria ou só gostou do sistema?', [
        { rotulo: 'Organizar', acao: () => (esconderPinguim(true), entrarMc()) },
        { rotulo: 'Gostei do sistema', acao: () => falar('Eu também. Moro aqui.', [], 2600) },
      ]);
  }, 700);

  if (!id.startsWith('projeto-')) return;
  const slug = id.slice('projeto-'.length);
  const p = porSlug.get(slug);
  if (!p) return;
  projetosVistos.add(slug);
  sessao.gravar('os.vistos', JSON.stringify([...projetosVistos]));

  if (projetosVistos.size === dados.projetos.length)
    window.setTimeout(
      () =>
        dica('todos', janelas.get(id)!.el, `Você viu os ${dados.projetos.length} projetos. Isso é mais dedicação do que muito recrutador. O próximo passo óbvio é…`, [
          opcaoContato('Falar com o Guilherme', 'Vi todos os seus projetos', `Olá, Guilherme! Vi os ${dados.projetos.length} projetos do seu portfólio e gostaria de conversar.`),
        ]),
      2500,
    );

  const especial: Record<string, string> = {
    rookgaard: 'Rookgaard! Eu comecei lá também. Fui morto por um rato.',
    stockgenius: 'Dica de investimento do agente: invista no Guilherme. Rentabilidade passada não garante… brincadeira, garante sim.',
    arteaqui: 'Projeto de TCC! O meu foi sobre caixas de papelão. Tirei 10.',
  };
  if (especial[slug])
    window.setTimeout(() => {
      const j = janelas.get(id);
      if (j?.aberta && !j.min && ativa === id) dica(slug, j.el, especial[slug], [{ rotulo: 'Haha', acao: () => esconderPinguim() }]);
    }, 4000);

  // Mais de um minuto no mesmo projeto.
  window.setTimeout(() => {
    const j = janelas.get(id);
    if (!j?.aberta || j.min || ativa !== id || recemFalou()) return;
    const opcoes: OpcaoPg[] =
      p.codigo === 'privado'
        ? [opcaoContato('Quero ver o código', `Acesso ao código: ${p.titulo}`, `Olá, Guilherme! Li sobre o ${p.titulo} e gostaria de ver o código. Pode liberar o acesso ao repositório?`)]
        : (p.codigo === 'aberto' || p.codigo === 'publico') && p.repo
          ? [{ rotulo: 'Quero ver o código', acao: () => (esconderPinguim(true), window.open(p.repo!, '_blank', 'noopener')) }]
          : [opcaoContato('Quero saber mais', `Sobre o ${p.titulo}`, `Olá, Guilherme! Li sobre o ${p.titulo} e queria saber como foi feito.`)];
    dica('leitura', j.el, 'Você está lendo tudo mesmo? Respeito. A maioria só olha as fotos.', [
      ...opcoes,
      { rotulo: 'Continuar lendo', acao: () => esconderPinguim() },
    ]);
  }, 60_000);
}

// 4. Modo escuro.
function falaNoir() {
  window.setTimeout(() => dica('noir', null, 'Modo escuro. Finalmente um ambiente adequado para um agente secreto.', []), 600);
}

// 5. A mesma janela arrastada várias vezes.
function contarArraste(id: string) {
  const n = (arrastes.get(id) ?? 0) + 1;
  arrastes.set(id, n);
  if (n === 4) dica('arraste', janelas.get(id)!.el, 'Ela fica melhor onde estava. Brincadeira. Eu nem sei onde ela estava.', []);
}

// 9. Fechou o Sobre mim sem falar com o Guilherme.
function falaSobreFechado() {
  if (contatoJaAberto) return;
  window.setTimeout(
    () =>
      dica('sobre', null, 'Você conheceu o Guilherme e foi embora sem dar oi? Ele vai ficar sabendo.', [
        opcaoContato('Dar oi', 'Oi!', 'Olá, Guilherme! Passei pelo seu portfólio e quis dar um oi.'),
        { rotulo: 'Depois eu falo', acao: () => falar('Vou cobrar.', [], 2400) },
      ]),
    400,
  );
}

// 10. O mouse saiu pelo topo da página, como quem vai fechar a aba (só depois de 1 minuto).
document.documentElement.addEventListener('mouseleave', (ev) => {
  if (ev.clientY > 2 || Date.now() - chegouEm < 60_000) return;
  dica('saida', null, 'Já vai? O cofre ainda está fechado e tem um jogo de Paciência te esperando.', [
    {
      rotulo: 'Ficar mais um pouco',
      acao: () => {
        if (humano()) {
          esconderPinguim(true);
          abrir('projetos');
        } else falar('Boa escolha. Comece pelo cofre:', opcoesMissao());
      },
    },
    { rotulo: 'Tchau, agente', acao: () => falar('Tchau! Volte sempre. Eu vou estar aqui. Escondido.', [], 3200) },
  ]);
});

/* A missão: uma mensagem confidencial que se autodestrói. */

let contagemMissao = 0;

function mostrarMissao() {
  window.clearInterval(contagemMissao);
  dialogo(
    'Mensagem confidencial',
    'i-cadeado',
    '<p><b>CONFIDENCIAL</b> · só para os olhos de quem está visitando.</p>' +
      '<p><b>Agente:</b> Pinguim, codinome Kernel<br>' +
      '<b>Missão:</b> abrir o cofre do agente e provar que você é humano<br>' +
      '<b>Recompensa:</b> o terminal secreto, com comandos que o Windows não tem<br>' +
      '<b>Lembrete:</b> você veio ver o portfólio do Guilherme. Não se distraia.</p>' +
      '<p class="autodestruir">Esta mensagem se autodestruirá em <b data-contagem>10</b> segundos.</p>',
    [
      { rotulo: 'Aceitar a missão', cmd: 'cofre', primario: true },
      { rotulo: 'Fingir que não vi', cmd: 'fechar:dialogo' },
    ],
  );
  const caixa = janelas.get('dialogo')!.el;
  let restam = 10;
  contagemMissao = window.setInterval(() => {
    const numero = $('[data-contagem]', caixa);
    // Se a caixa fechou ou virou outra mensagem, a contagem para.
    if (!numero || !janelas.get('dialogo')!.aberta) {
      window.clearInterval(contagemMissao);
      return;
    }
    restam -= 1;
    numero.textContent = String(restam);
    if (restam > 0) return;
    window.clearInterval(contagemMissao);
    caixa.classList.add('explodindo');
    window.setTimeout(() => {
      fechar('dialogo', { semAnim: true });
      caixa.classList.remove('explodindo');
      mostrarBalao('Mensagem autodestruída', 'O agente pede desculpas pela fumaça.', null);
    }, semMovimento() ? 0 : 650);
  }, 1000);
}

/* O cofre do agente: um desafio simples, com as pistas no próprio sistema. Quem abre ganha o
   terminal com "privilégios de ser humano" e os comandos secretos, que o terminal do Windows não tem. */

const cofre = janelas.get('cofre')!;
const discos = $$<HTMLOutputElement>('[data-valor]', cofre.el);
const statusCofre = $('[data-cofre-status]', cofre.el)!;
let tentativasCofre = 0;

const humano = () => sessao.ler('os.humano') === '1';
// Projetos nas duas pastas (o último algarismo), depois quatro pegadinhas: os pinguins do Compressor (3),
// a arca, que era de Noé (0), o que Sócrates sabia (1) e a precedência da multiplicação (6).
const combinacao = () => [dados.projetos.length % 10, 3, 0, 1, 6];

function abrirCofre() {
  tentativasCofre = 0;
  for (const d of discos) d.textContent = '0';
  statusCofre.textContent = '';
  cofre.el.classList.remove('cofre-aberto');
  cofre.geo = null;
  abrir('cofre', pinguim.hidden ? null : pinguim);
  $<HTMLButtonElement>('.disco button', cofre.el)?.focus({ preventScroll: true });
}

function girarDisco(i: number, passo: number) {
  const d = discos[i];
  if (!d) return;
  d.textContent = String((Number(d.textContent) + passo + 10) % 10);
  if (!semMovimento())
    d.animate([{ transform: `translateY(${-passo * 8}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 160 });
}

cofre.el.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('[data-disco]');
  if (b) girarDisco(Number(b.dataset.disco), Number(b.dataset.passo));
});

cofre.el.addEventListener('keydown', (ev) => {
  const disco = (ev.target as Element).closest('.disco');
  if (!disco) return;
  const i = discos.indexOf(disco.querySelector<HTMLOutputElement>('[data-valor]')!);
  if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
    ev.preventDefault();
    girarDisco(i, ev.key === 'ArrowUp' ? 1 : -1);
  } else if (/^[0-9]$/.test(ev.key)) {
    ev.preventDefault();
    discos[i].textContent = ev.key;
    $$<HTMLButtonElement>('.disco button[data-passo="1"]', cofre.el)[i + 1]?.focus();
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    testarCofre();
  }
});

const ERROS_COFRE = [
  'Errado. O agente desconfia que você é um robô.',
  'Quase... ou não. Tente de novo.',
  'O cofre riu de você. Baixinho.',
  'Bip bop? Brincadeira. Tente outra vez.',
];

function testarCofre() {
  const certa = combinacao();
  if (discos.every((d, i) => Number(d.textContent) === certa[i])) {
    statusCofre.textContent = 'Acesso concedido. Bem-vindo, humano.';
    cofre.el.classList.add('cofre-aberto');
    sessao.gravar('os.humano', '1');
    window.setTimeout(() => {
      fechar('cofre');
      liberarTerminal();
    }, semMovimento() ? 300 : 1200);
    return;
  }
  tentativasCofre += 1;
  if (tentativasCofre === 3)
    dica('cofre', cofre.el, 'Psiu: quem construiu a arca foi Noé, não Moisés.', [
      { rotulo: 'Valeu, agente', acao: () => esconderPinguim() },
    ]);
  statusCofre.textContent =
    ERROS_COFRE[(tentativasCofre - 1) % ERROS_COFRE.length] +
    (tentativasCofre >= 2
      ? ' Dica: a primeira resposta está nas duas pastas de projetos, somadas. As outras são pegadinhas: leia de novo, com calma.'
      : '');
  if (!semMovimento())
    $('.cofre-segredo', cofre.el)!.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-10px)' },
        { transform: 'translateX(10px)' },
        { transform: 'translateX(-6px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 380 },
    );
}

/* O terminal de quem abriu o cofre */

const LEMBRETES = [
  '(Lembrete do agente: você veio ver o portfólio do Guilherme. Digite abrir projetos.)',
  '(Não se distraia, humano: o portfólio do Guilherme está em abrir projetos.)',
  '(Missão principal: ver o portfólio do Guilherme. Missão secundária: se divertir.)',
  `(Ainda dá tempo de ver os ${dados.projetos.length} projetos do Guilherme: abrir projetos.)`,
];

function lembrete() {
  escrever(`${sortear(LEMBRETES)}\n\n`, 't-azul');
}

function atualizarPrompt() {
  const usuario = humano() ? 'humano' : 'guilherme';
  $('.prompt .t-verde', terminal)!.textContent = `${usuario}@guios`;
  definirCwd(cwd);
}

function liberarTerminal() {
  atualizarPrompt();
  ajudaMostrada = true;
  abrir('terminal', itemDock('terminal'));
  escreverHtml(
    '\n<span class="t-verde">╔══════════════════ ACESSO CONCEDIDO ══════════════════╗</span>\n' +
      '<span class="t-amarelo">  Parabéns! Você conseguiu acessar o terminal com\n' +
      '  privilégios de ser humano com QI adequado.</span>\n' +
      '<span class="t-verde">╚══════════════════════════════════════════════════════╝</span>\n',
  );
  escrever('Comandos secretos liberados. O terminal do Windows não tem nenhum deles: veja a lista logo abaixo.\n');
  lembrete();
  rodarComEco('ajuda');
}

// cowsay: o agente fala o que você escrever, num balão.
function quebrar(texto: string, largura: number) {
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of texto.split(/\s+/)) {
    if (atual && (atual + ' ' + palavra).length > largura) {
      linhas.push(atual);
      atual = palavra;
    } else atual = atual ? `${atual} ${palavra}` : palavra;
  }
  if (atual) linhas.push(atual);
  return linhas.map((l) => (l.length > largura ? l.slice(0, largura) : l));
}

const AGENTE_ASCII = [
  '    \\',
  '     \\    .----.',
  '          | ■■ |',
  '          |  ▼ |',
  '         /|  ┃ |\\',
  '        ( |  ┃ | )',
  "          '----'",
  '          _/  \\_',
].join('\n');

function cowsay(texto: string) {
  const linhas = quebrar(texto.trim() || 'Já viu o portfólio do Guilherme?', 38);
  const larg = Math.max(...linhas.map((l) => l.length));
  let s = ` ${'_'.repeat(larg + 2)}\n`;
  if (linhas.length === 1) s += `< ${linhas[0]} >\n`;
  else
    linhas.forEach((l, i) => {
      const [a, b] = i === 0 ? ['/', '\\'] : i === linhas.length - 1 ? ['\\', '/'] : ['|', '|'];
      s += `${a} ${l.padEnd(larg)} ${b}\n`;
    });
  s += ` ${'-'.repeat(larg + 2)}\n${AGENTE_ASCII}\n\n`;
  escrever(s);
  lembrete();
}

// fortune: a frase do dia, sempre puxando um projeto.
const SORTES: Record<string, string> = {
  manday: 'Segunda-feira também pode ser um bom dia. Depende do quadro. (abrir manday)',
  'portal-do-colaborador': 'Férias aprovadas são a melhor notificação que existe. (abrir portal)',
  'analisador-de-cartoes': 'Toda fatura conta uma história. Esta confere a soma. (abrir analisador)',
  cais: 'Todo deploy merece um porto seguro e um caminho de volta. (abrir cais)',
  'academia-dos-sabios': '"Conhece-te a ti mesmo." Sócrates. Hoje ele responde de volta. (abrir academia)',
  compressor: 'Um PDF 75% menor é um PDF 75% mais feliz. (abrir compressor)',
  'dashboards-hub': 'Um login, três painéis e nenhum post-it com senha. (abrir dashboards-hub)',
  alexandria: 'Um tenant nunca vê o outro. Nem se pedir com jeitinho. (abrir alexandria)',
  'gymnous-mind': 'Treino bom é o que sobe a carga sozinho. (abrir gymnous)',
  stockgenius: 'Palpite é na feira; aqui a análise é auditável. (abrir stockgenius)',
  nous: 'A melhor nuvem é a que roda no seu PC. (abrir nous)',
  'llm-hub': 'VRAM cheia não é destino. Um clique resolve. (abrir llm-hub)',
  rookgaard: 'Em Rookgaard todo mundo começa do zero. O jogo também: nenhum arquivo de imagem. (abrir rookgaard)',
  arteaqui: 'Tem roda de capoeira perto de você. O mapa sabe onde. (abrir arteaqui)',
};

function fortune() {
  const frases = Object.entries(SORTES)
    .filter(([slug]) => porSlug.has(slug))
    .map(([, f]) => f);
  escrever(`${sortear(frases)}\n\n`, 't-amarelo');
  lembrete();
}

// sl: o trem dos projetos, para quando alguém erra o ls.
function sl() {
  const vagao = (nome: string) => [
    '                 ',
    '                 ',
    '  _____________  ',
    ' |             | ',
    ` | ${(nome.length > 11 ? `${nome.slice(0, 10)}…` : nome).padEnd(11)} | `,
    '=|_____________|=',
    '   (o)     (o)   ',
  ];
  const locomotiva = (quadro: number) => [
    quadro % 2 ? '   (@@)  ( )  (@) ' : '  ( )  (@@@)  ( ) ',
    quadro % 2 ? '      ( )  (@)    ' : '     (@)  ( )     ',
    '       ||         ',
    '  _____||______   ',
    ' |  []  GuiOs  |  ',
    ' |_____________|==',
    '  (O)(O)   (O)(O) ',
  ];
  const vagoes = dados.projetos.slice(0, 6).map((p) => vagao(p.titulo));
  const desenho = (quadro: number) => locomotiva(quadro).map((linha, i) => linha + vagoes.map((v) => v[i]).join(''));
  const comprimento = desenho(0)[0].length;

  const medida = document.createElement('span');
  medida.textContent = 'M'.repeat(10);
  saida.append(medida);
  const colunas = Math.max(40, Math.floor(terminal.clientWidth / (medida.getBoundingClientRect().width / 10)) - 2);
  medida.remove();

  const fim = () => {
    escrever('Piuí! Esse era o trem dos projetos. (O sl existe para quem digita ls errado.)\n');
    lembrete();
    entrada.disabled = false;
    entrada.focus({ preventScroll: true });
    terminal.scrollTop = terminal.scrollHeight;
  };

  const bloco = document.createElement('div');
  bloco.className = 'trem';
  saida.append(bloco);
  terminal.scrollTop = terminal.scrollHeight;
  entrada.disabled = true;
  let pos = colunas;
  let quadro = 0;
  const t = window.setInterval(() => {
    quadro += 1;
    pos -= 2;
    bloco.textContent = desenho(quadro >> 2)
      .map((l) => (pos >= 0 ? ' '.repeat(pos) + l : l.slice(-pos)).slice(0, colunas))
      .join('\n');
    if (pos < -comprimento) {
      window.clearInterval(t);
      bloco.remove();
      fim();
    }
  }, 40);
}


/* ============================================================
   Mais easter eggs: protetor de tela, tela azul, óculos na foto e a chuva do matrix
   ============================================================ */

/* Protetor de tela: depois de 2 minutos parado, o logo quica pelas bordas. Acertar o canto
   em cheio solta confete. */

const protetorEl = $('[data-protetor]')!;
const dvdEl = $('[data-dvd]', protetorEl)!;
const cantoEl = $('[data-canto]', protetorEl)!;
const ESPERA_PROTETOR = 120_000;
const CORES_DVD = ['#5fd7ff', '#ff6fb5', '#9d7dff', '#ffc046', '#7ee787', '#ff8a5c'];
let quadroProtetor = 0;
let protetorDesde = 0;

for (const evento of ['pointerdown', 'wheel', 'touchstart']) document.addEventListener(evento, () => (ultimaAtividade = Date.now()), true);

function ligarProtetor() {
  esconderPinguim(true);
  fecharPopovers();
  protetorEl.hidden = false;
  protetorDesde = Date.now();
  const w = innerWidth;
  const h = innerHeight;
  const lw = dvdEl.offsetWidth;
  const lh = dvdEl.offsetHeight;
  let x = Math.random() * (w - lw);
  let y = Math.random() * (h - lh);
  let vx = (Math.random() < 0.5 ? -1 : 1) * 170;
  let vy = (Math.random() < 0.5 ? -1 : 1) * 125;
  let cor = 0;
  let antes = performance.now();
  const passo = (agora: number) => {
    const dt = Math.min(0.05, (agora - antes) / 1000);
    antes = agora;
    x += vx * dt;
    y += vy * dt;
    let bateuX = false;
    let bateuY = false;
    if (x <= 0 || x >= w - lw) {
      x = limitarNum(x, 0, w - lw);
      vx = -vx;
      bateuX = true;
    }
    if (y <= 0 || y >= h - lh) {
      y = limitarNum(y, 0, h - lh);
      vy = -vy;
      bateuY = true;
    }
    if (bateuX || bateuY) {
      cor = (cor + 1) % CORES_DVD.length;
      dvdEl.style.color = CORES_DVD[cor];
      dvdEl.style.filter = `hue-rotate(${cor * 60}deg)`;
      // Canto: bateu numa borda com a outra a poucos pixels.
      const pertoX = x < 8 || x > w - lw - 8;
      const pertoY = y < 8 || y > h - lh - 8;
      if ((bateuX && pertoY) || (bateuY && pertoX)) acertouCanto();
    }
    dvdEl.style.transform = `translate(${x}px, ${y}px)`;
    quadroProtetor = requestAnimationFrame(passo);
  };
  quadroProtetor = requestAnimationFrame(passo);
}

function acertouCanto() {
  cantoEl.hidden = false;
  window.setTimeout(() => (cantoEl.hidden = true), 2600);
  for (let i = 0; i < 90; i++) {
    const c = document.createElement('i');
    c.className = 'confete';
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = sortear(CORES_DVD);
    c.style.animationDuration = `${1.6 + Math.random() * 1.8}s`;
    c.style.animationDelay = `${Math.random() * 0.5}s`;
    protetorEl.append(c);
    window.setTimeout(() => c.remove(), 4200);
  }
}

function desligarProtetor() {
  if (protetorEl.hidden) return;
  cancelAnimationFrame(quadroProtetor);
  protetorEl.hidden = true;
  cantoEl.hidden = true;
  for (const c of $$('.confete', protetorEl)) c.remove();
  ultimaAtividade = Date.now();
}

for (const evento of ['pointermove', 'pointerdown', 'wheel', 'touchstart'])
  protetorEl.addEventListener(evento, () => {
    if (Date.now() - protetorDesde > 500) desligarProtetor();
  });

window.setInterval(() => {
  if (!protetorEl.hidden || movel.matches || semMovimento()) return;
  if (!bootEl.hidden || !desligadaEl.hidden || !desligarEl.hidden || !telaAzulEl.hidden) return;
  if (Date.now() - ultimaAtividade > ESPERA_PROTETOR) ligarProtetor();
}, 2000);

/* Tela azul: format c: ou del system32 no terminal. Qualquer tecla volta. */

const telaAzulEl = $('[data-tela-azul]')!;

function telaAzul() {
  fecharPopovers();
  esconderPinguim(true);
  telaAzulEl.hidden = false;
  entrada.blur();
  const sair = (ev: Event) => {
    ev.preventDefault();
    ev.stopPropagation();
    telaAzulEl.hidden = true;
    document.removeEventListener('keydown', sair, true);
    telaAzulEl.removeEventListener('pointerdown', sair);
    escrever('O sistema se recuperou de um erro grave. Ninguém viu nada.\n\n', 't-amarelo');
    terminal.scrollTop = terminal.scrollHeight;
    entrada.focus({ preventScroll: true });
  };
  window.setTimeout(() => {
    document.addEventListener('keydown', sair, true);
    telaAzulEl.addEventListener('pointerdown', sair);
  }, 700);
}

/* Óculos de agente: três cliques na foto do Sobre mim. */

const fotoAgente = $('[data-foto-agente]')!;
const nomeSobre = $('[data-nome]')!;
let cliquesFoto = 0;
let timerFoto = 0;

fotoAgente.addEventListener('click', () => {
  cliquesFoto += 1;
  window.clearTimeout(timerFoto);
  timerFoto = window.setTimeout(() => (cliquesFoto = 0), 650);
  if (cliquesFoto >= 3) {
    cliquesFoto = 0;
    vestirOculos();
  }
});

function vestirOculos() {
  if (fotoAgente.classList.contains('de-oculos')) return;
  const nomeOriginal = nomeSobre.textContent;
  fotoAgente.classList.add('de-oculos');
  const descida = semMovimento() ? 0 : 1650;
  window.setTimeout(() => (nomeSobre.textContent = `Agente ${dados.nome.split(' ')[0]}`), descida);
  window.setTimeout(() => {
    if (!pinguimPode() || estadoPg !== 'oculto') return;
    const perto = esconderijos(janelas.get('sobre')!.el);
    const todos = perto.length ? perto : esconderijos();
    if (!todos.length) return;
    aparecer(sortear(todos), 'inteiro');
    window.setTimeout(() => falar('Disfarce perfeito.', [], 3500), semMovimento() ? 0 : 440);
  }, descida + 200);
  window.setTimeout(() => {
    fotoAgente.classList.add('tirando');
    window.setTimeout(() => {
      fotoAgente.classList.remove('de-oculos', 'tirando');
      nomeSobre.textContent = nomeOriginal;
    }, 450);
  }, descida + 6500);
}

/* matrix: a chuva verde cobre o terminal, com os nomes dos projetos caindo no meio. */

function matrix() {
  const despertar = () => {
    escrever('Acorde, visitante… o portfólio te espera.\n\n', 't-verde');
    terminal.scrollTop = terminal.scrollHeight;
  };
  // A chuva só começa quando a pessoa pede, então aparece mesmo com as animações do sistema
  // desligadas. Para com qualquer tecla, com um toque ou sozinha em 20 segundos.
  const corpo = terminal.parentElement!;
  const canvas = document.createElement('canvas');
  canvas.className = 'matrix';
  corpo.append(canvas);
  const w = corpo.clientWidth;
  const h = corpo.clientHeight;
  const dpr = devicePixelRatio || 1;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const tam = 16;
  ctx.font = `${tam}px monospace`;
  const colunas = Math.floor(w / tam);
  const gotas = Array.from({ length: colunas }, () => Math.random() * -(h / tam));
  const palavra: (string | null)[] = Array(colunas).fill(null);
  const pos = Array(colunas).fill(0);
  const nomes = dados.projetos.map((p) => p.titulo.toUpperCase());
  const simbolos = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホ0123456789$#*+<>=GUIOS';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  let antes = 0;
  let quadro = 0;
  const desenhar = (agora: number) => {
    quadro = requestAnimationFrame(desenhar);
    if (agora - antes < 55) return;
    antes = agora;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < colunas; i++) {
      let letra: string;
      if (palavra[i]) {
        letra = palavra[i]![pos[i]++];
        if (pos[i] >= palavra[i]!.length) palavra[i] = null;
        ctx.fillStyle = '#eaffef';
      } else {
        letra = simbolos[Math.floor(Math.random() * simbolos.length)];
        ctx.fillStyle = '#35ff6a';
        if (Math.random() < 0.004) {
          palavra[i] = sortear(nomes);
          pos[i] = 0;
        }
      }
      ctx.fillText(letra, i * tam, gotas[i] * tam);
      if (gotas[i] * tam > h && Math.random() > 0.975) gotas[i] = 0;
      gotas[i] += 1;
    }
    ctx.fillStyle = '#000';
    ctx.fillRect(0, h - 26, w, 26);
    ctx.fillStyle = '#35ff6a';
    ctx.textAlign = 'center';
    ctx.fillText('qualquer tecla ou um toque para acordar', w / 2, h - 8);
    ctx.textAlign = 'left';
  };
  quadro = requestAnimationFrame(desenhar);
  entrada.disabled = true;
  let fimAutomatico = 0;
  const parar = (ev?: Event) => {
    ev?.preventDefault();
    ev?.stopPropagation();
    window.clearTimeout(fimAutomatico);
    cancelAnimationFrame(quadro);
    canvas.remove();
    document.removeEventListener('keydown', parar, true);
    canvas.removeEventListener('pointerdown', parar);
    entrada.disabled = false;
    despertar();
    entrada.focus({ preventScroll: true });
  };
  fimAutomatico = window.setTimeout(() => parar(), 20_000);
  window.setTimeout(() => {
    document.addEventListener('keydown', parar, true);
    canvas.addEventListener('pointerdown', parar);
  }, 350);
}

/* ============================================================
   Jogos: Paciência, Campo Minado e Sudoku (os dois primeiros em paciencia.ts e minas.ts; o
   Sudoku é o site do projeto Guilhermecmt/Sudoku, aberto num iframe)
   ============================================================ */

const jogosProntos = new Set<string>();

// O pinguim comenta quando dá: perto da janela do jogo, se houver lugar.
function comentarPinguim(id: string, texto: string, opcoes: OpcaoPg[] = []) {
  if (!pinguimPode() || estadoPg !== 'oculto') return;
  const perto = esconderijos(janelas.get(id)?.el ?? null);
  const todos = perto.length ? perto : esconderijos();
  if (!todos.length) return;
  aparecer(sortear(todos), 'inteiro');
  window.setTimeout(() => falar(texto, opcoes, opcoes.length ? 12_000 : 4500), semMovimento() ? 0 : 440);
}

// A janela do Campo Minado acompanha o tamanho do tabuleiro de cada nível.
function ajustarAoConteudo(id: string) {
  const j = janelas.get(id);
  if (!j?.aberta || !j.geo || movel.matches) return;
  const conteudo = $('.janela-corpo > *', j.el)!;
  const a = area();
  const w = Math.min(Math.ceil(conteudo.getBoundingClientRect().width) + 8, a.w);
  j.geo.w = w;
  aplicar(j);
  const h = j.el.offsetHeight;
  j.geo.x = limitarNum(j.geo.x, a.x, a.x + a.w - w);
  j.geo.y = limitarNum(j.geo.y, a.y, a.y + a.h - h);
  aplicar(j);
}

function prepararJogo(id: string) {
  if (jogosProntos.has(id)) return;
  jogosProntos.add(id);
  if (id === 'minas') {
    let primeira = true;
    iniciarMinas({
      raiz: $('[data-minas]')!,
      aoMudarTamanho: () => {
        ajustarAoConteudo('minas');
        // Na primeira vez, centraliza de novo, já com o tamanho certo.
        const j = janelas.get('minas')!;
        if (primeira && j.geo && !movel.matches) {
          primeira = false;
          const a = area();
          j.geo.x = Math.round(a.x + (a.w - j.geo.w) / 2);
          j.geo.y = Math.round(a.y + Math.max(0, (a.h - j.el.offsetHeight) / 2 - 20));
          aplicar(j);
        }
      },
      aoVencer: (s, recorde) => {
        const tempo = `${s} ${s === 1 ? 'segundo' : 'segundos'}`;
        comentarPinguim('minas', recorde ? `${tempo}. Recorde! Óculos escuros merecidos.` : `Nenhuma explosão. ${tempo}, agente.`);
      },
      aoPerder: () =>
        comentarPinguim(
          'minas',
          sortear(['Boom. Acontece.', 'Essa mina não estava no mapa. Ou estava.', 'Calma: até o Guilherme já explodiu algumas.']),
        ),
    });
  } else if (id === 'sudoku') {
    const quadro = $<HTMLIFrameElement>('.sudoku-quadro')!;
    quadro.src = quadro.dataset.src!;
    // O clique dentro do iframe não chega aqui; a página só perde o foco. Aí a janela vem para a frente.
    window.addEventListener('blur', () => {
      if (document.activeElement === quadro) focar('sudoku');
    });
  } else if (id === 'paciencia') {
    iniciarPaciencia({
      raiz: $('[data-paciencia]')!,
      aoVencer: () =>
        comentarPinguim('paciencia', 'Você ganhou na paciência. Agora tenha paciência e veja os projetos.', [
          { rotulo: 'Ver os projetos', acao: () => (esconderPinguim(true), abrir('projetos')) },
          { rotulo: 'Mais uma partida', acao: () => esconderPinguim() },
        ]),
    });
  }
}

/* ============================================================
   Correio
   ============================================================ */

const correio = $<HTMLFormElement>('[data-correio]')!;
correio.addEventListener('submit', (e) => {
  e.preventDefault();
  const assunto = (correio.elements.namedItem('subject') as HTMLInputElement).value;
  const corpo = (correio.elements.namedItem('body') as HTMLTextAreaElement).value;
  location.href = `mailto:${dados.email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
});

async function copiarEmail() {
  try {
    await navigator.clipboard.writeText(dados.email);
    mostrarBalao('E-mail copiado', dados.email, null);
  } catch {
    mostrarBalao('Não deu para copiar', dados.email, null);
  }
}

/* ============================================================
   Comandos (data-cmd) e cliques
   ============================================================ */

function origemPara(origem?: Element | null, id?: string) {
  if (origem && !origem.closest('.menu-lista, .menu-iniciar, .central')) return $('.ic-box', origem) ?? origem;
  return id ? itemDock(id) : null;
}

function executar(cmd: string, origem?: Element | null) {
  const i = cmd.indexOf(':');
  const nome = i < 0 ? cmd : cmd.slice(0, i);
  const arg = i < 0 ? '' : cmd.slice(i + 1);
  const doDialogo = !!origem?.closest('[data-dlg-acoes]');

  switch (nome) {
    case 'abrir':
      abrir(arg, origemPara(origem, arg));
      break;
    case 'projeto':
      selecionar(arg, false);
      abrir(`projeto-${arg}`, origemPara(origem, `projeto-${arg}`));
      break;
    case 'trocar': {
      const atualEl = origem?.closest<HTMLElement>('.janela');
      const atual = atualEl ? janelas.get(atualEl.dataset.janela!) : null;
      const nova = janelas.get(`projeto-${arg}`);
      if (atual && nova && !nova.aberta) {
        const geo = atual.geo ? { ...atual.geo } : undefined;
        nova.max = atual.max;
        nova.el.classList.toggle('maximizada', nova.max);
        nova.antes = atual.antes;
        fechar(atual.id, { semAnim: true, semUrl: true });
        abrir(nova.id, null, { geo });
      } else abrir(`projeto-${arg}`);
      $('.rolagem', nova?.el ?? document)?.scrollTo(0, 0);
      break;
    }
    case 'focar': {
      const j = janelas.get(arg);
      if (j?.min) restaurar(j);
      else focar(arg);
      break;
    }
    case 'fechar':
      fechar(arg || ativa);
      break;
    case 'fechar-tudo':
      fecharTodas();
      break;
    case 'minimizar':
      minimizar(ativa);
      break;
    case 'zoom':
      zoom(ativa);
      break;
    case 'esconder-tudo':
      for (const j of visiveis()) minimizar(j.id);
      break;
    case 'mc':
      alternarMc();
      break;
    case 'area':
      irParaArea(Number(arg));
      break;
    case 'ocultos':
      aplicarOcultos(!('ocultos' in raiz.dataset), true);
      break;
    case 'mover-area':
      moverParaArea(ativa, Number(arg));
      break;
    case 'cofre':
      abrirCofre();
      break;
    case 'testar-cofre':
      testarCofre();
      break;
    case 'neofetch':
      abrir('terminal', origemPara(origem, 'terminal'));
      rodarComEco('neofetch');
      break;
    case 'busca':
      abrirBusca();
      break;
    case 'central': {
      const btn = $('[data-pop][aria-controls="central"]');
      fecharPopovers();
      if (btn) abrirPopover(btn);
      return;
    }
    case 'esquema':
      local.gravar('os.esquema', arg);
      aplicarAparencia();
      if (arg === 'noir') falaNoir();
      return;
    case 'ceu':
      local.gravar('os.ceu', arg);
      aplicarAparencia();
      return;
    case 'vista':
      definirVista(arg);
      break;
    case 'espiar':
      espiar(arg || explAtual().selecionado);
      break;
    case 'abrir-sel': {
      const s = explAtual().selecionado;
      abrir(`projeto-${s}`, $('.ic-box', itemPr(s) ?? document));
      break;
    }
    case 'fechar-espiar':
      fecharEspiar();
      break;
    case 'abrir-espiado': {
      const s = espiado;
      fecharEspiar();
      if (s) abrir(`projeto-${s}`, $('.ic-box', itemPr(s) ?? document));
      break;
    }
    case 'link':
      window.open(arg, '_blank', 'noopener');
      break;
    case 'copiar-email':
      copiarEmail();
      break;
    case 'blog-antigo':
      dialogo(
        'portfolio-v1 (parecia um blog).html',
        'i-aviso',
        '<p>Este arquivo está na Lixeira porque parecia um blog.</p><p>Ele foi substituído pelo sistema que você está usando agora.</p>',
        [{ rotulo: 'OK', cmd: 'fechar:dialogo', primario: true }],
      );
      break;
    case 'esvaziar-lixeira':
      dialogo(
        'Confirmar exclusão de arquivo',
        'i-aviso',
        '<p>Tem certeza de que deseja excluir permanentemente <b>portfolio-v1 (parecia um blog).html</b>?</p>',
        [
          { rotulo: 'Sim', cmd: 'confirmar-esvaziar', primario: true },
          { rotulo: 'Não', cmd: 'fechar:dialogo' },
        ],
      );
      break;
    case 'confirmar-esvaziar':
      esvaziarLixeira();
      break;
    case 'logoff':
    case 'desligar-logoff':
    case 'reiniciar':
      esconderDesligar();
      fecharPopovers();
      ligar(true);
      break;
    case 'desligar':
      mostrarDesligar();
      break;
    case 'desligar-agora':
      desligarAgora();
      break;
    case 'cancelar-desligar':
      esconderDesligar();
      break;
    case 'ligar':
      ligar(true);
      break;
  }

  if (doDialogo && cmd !== 'fechar:dialogo') fechar('dialogo');
  fecharPopovers();
}

document.addEventListener('click', (ev) => {
  const alvo = ev.target as Element;

  if (mcAtivo) {
    const jEl = alvo.closest<HTMLElement>('.janela');
    if (jEl) {
      ev.preventDefault();
      sairMc(jEl.dataset.janela);
      return;
    }
    sairMc();
    if (!alvo.closest('.dock, .barra-menu')) return;
  }

  const acao = alvo.closest<HTMLElement>('[data-acao]');
  if (acao) {
    const id = acao.closest<HTMLElement>('.janela')!.dataset.janela!;
    if (acao.dataset.acao === 'fechar') fechar(id);
    else if (acao.dataset.acao === 'minimizar') minimizar(id);
    else zoom(id);
    return;
  }

  const pop = alvo.closest<HTMLElement>('[data-pop]');
  if (pop) {
    alternarPopover(pop);
    return;
  }

  const duplo = alvo.closest<HTMLElement>('[data-cmd-duplo]');
  if (duplo) {
    for (const o of $$('[data-cmd-duplo].sel')) o.classList.remove('sel');
    duplo.classList.add('sel');
    if (ev.detail === 0 || ultimoPonteiro !== 'mouse') executar(duplo.dataset.cmdDuplo!, duplo);
    fecharPopovers();
    return;
  }

  const cmdEl = alvo.closest<HTMLElement>('[data-cmd]');
  if (cmdEl && !ev.defaultPrevented) {
    if (cmdEl.tagName === 'A') ev.preventDefault();
    executar(cmdEl.dataset.cmd!, cmdEl);
    return;
  }

  // Links internos para um projeto abrem a janela dele, sem recarregar a página.
  const link = alvo.closest<HTMLAnchorElement>('a[href^="/projetos/"]');
  if (link && !ev.defaultPrevented && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && ev.button === 0) {
    const m = link.getAttribute('href')!.match(/^\/projetos\/([^/]+)\/?$/);
    if (m && janelas.has(`projeto-${m[1]}`)) {
      ev.preventDefault();
      executar(`projeto:${m[1]}`, link);
      return;
    }
  }

  if (!alvo.closest('.menu-lista, .menu-iniciar, .central')) fecharPopovers();
  if (!alvo.closest('.janela, .dock')) for (const o of $$('[data-cmd-duplo].sel')) o.classList.remove('sel');
});

document.addEventListener('dblclick', (ev) => {
  const duplo = (ev.target as Element).closest<HTMLElement>('[data-cmd-duplo]');
  if (duplo && ultimoPonteiro === 'mouse') executar(duplo.dataset.cmdDuplo!, duplo);
});

/* ============================================================
   Teclado
   ============================================================ */

document.addEventListener('keydown', (ev) => {
  if (!protetorEl.hidden) {
    ev.preventDefault();
    desligarProtetor();
    return;
  }
  const alvo = ev.target as Element;
  const emCampo = !!alvo.closest('input, textarea, select, [contenteditable="true"]');

  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
    ev.preventDefault();
    if (buscaEl.hidden) abrirBusca();
    else fecharBusca();
    return;
  }

  if (!buscaEl.hidden) {
    if (ev.key === 'Escape') fecharBusca();
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      selBusca = limitarNum(selBusca + (ev.key === 'ArrowDown' ? 1 : -1), 0, resultados.length - 1);
      marcarBusca();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      executarBusca(selBusca);
    }
    return;
  }

  if (espiado) {
    if (ev.key === 'Escape' || ev.key === ' ') {
      ev.preventDefault();
      fecharEspiar();
    } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      vizinhoEspiado(ev.key === 'ArrowRight' ? 1 : -1);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      executar('abrir-espiado');
    }
    return;
  }

  if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && (ev.code === 'Period' || ev.key === '.' || ev.key === '>')) {
    ev.preventDefault();
    aplicarOcultos(!('ocultos' in raiz.dataset), true);
    return;
  }

  if (ev.ctrlKey && ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
    ev.preventDefault();
    irParaArea(areaAtual + (ev.key === 'ArrowRight' ? 1 : -1));
    return;
  }

  if (ev.key === 'Escape') {
    if (mcAtivo) sairMc();
    else if (!desligarEl.hidden) esconderDesligar();
    else fecharPopovers();
    return;
  }

  if (emCampo) return;

  if (ev.key === '/') {
    ev.preventDefault();
    abrirBusca();
  } else if (ev.key === 'F3') {
    ev.preventDefault();
    alternarMc();
  } else if (ativa && ehPasta(ativa) && !mcAtivo) {
    const ex = explDe(ativa);
    const emControle = alvo.closest('button, a, summary') && !alvo.closest('.pr-item');
    if (ev.key === ' ' && !emControle) {
      ev.preventDefault();
      espiar(ex.selecionado);
    } else if (ev.key.startsWith('Arrow') && !emControle) {
      ev.preventDefault();
      moverSelecao(ex, ev.key);
    } else if (ev.key === 'Enter' && !emControle) {
      ev.preventDefault();
      abrir(`projeto-${ex.selecionado}`, $('.ic-box', itemPr(ex.selecionado) ?? document));
    }
  }
});

/* ============================================================
   Começo
   ============================================================ */

if ('erro404' in os.dataset) {
  const caminho = $('[data-caminho]');
  if (caminho) caminho.textContent = decodeURIComponent(location.pathname);
}

aplicarAparencia();
aplicarOcultos(local.ler('os.ocultos') === '1');
atualizarPrompt();
definirVista(local.ler('os.vista') ?? (movel.matches ? 'lista' : 'icones'));
for (const ex of exploradores) selecionar(ex.selecionado, false);
atualizarBarra();
atualizarDock();
relogio();
setInterval(relogio, 15_000);
ligar();

/* ============================================================
   Ainda mais easter eggs: código Konami, janela sacudida, o relógio que volta a 2018, datas
   especiais, o recado no console, a aba que chama de volta e os comandos novos do terminal
   ============================================================ */

// O agente fala onde der; sem lugar para ele (ou no celular), o recado vai no balão do sistema.
function pinguimDiz(texto: string, opcoes: OpcaoPg[] = [], perto: HTMLElement | null = null, titulo = 'Agente Kernel', acao: string | null = null) {
  const tentar = () => {
    if (pinguimPode() && estadoPg === 'oculto') {
      const p = esconderijos(perto);
      const todos = p.length ? p : esconderijos();
      if (todos.length) {
        aparecer(sortear(todos), 'inteiro');
        window.setTimeout(() => falar(texto, opcoes, opcoes.length ? 12_000 : 5000), semMovimento() ? 0 : 440);
        return;
      }
    }
    mostrarBalao(titulo, texto, acao);
  };
  if (estadoPg !== 'oculto') {
    esconderPinguim(true);
    window.setTimeout(tentar, 200);
  } else tentar();
}

/* Código Konami (↑ ↑ ↓ ↓ ← → ← → B A): o sistema dá uma volta inteira e o agente ganha vidas. */

const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
let passoKonami = 0;

document.addEventListener('keydown', (ev) => {
  if ((ev.target as Element).closest('input, textarea, select, [contenteditable="true"]')) return;
  const k = ev.key.toLowerCase();
  if (k === KONAMI[passoKonami]) passoKonami += 1;
  // ↑ ↑ ↑ ainda conta como o começo certo.
  else passoKonami = k === 'arrowup' ? (passoKonami === 2 ? 2 : 1) : 0;
  if (passoKonami < KONAMI.length) return;
  passoKonami = 0;
  konami();
});

function konami() {
  fecharPopovers();
  const fim = () => {
    raiz.style.background = '';
    pinguimDiz(
      '+30 vidas! Use uma para ver os projetos do Guilherme.',
      [
        { rotulo: 'Abrir os projetos', acao: () => (esconderPinguim(true), abrir('projetos')) },
        { rotulo: 'Guardar as vidas', acao: () => falar('Sábio. Vida extra nunca é demais.', [], 2800) },
      ],
      null,
      '+30 vidas',
      'abrir:projetos',
    );
  };
  if (semMovimento()) {
    fim();
    return;
  }
  raiz.style.background = '#000';
  document.body
    .animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 1100, easing: 'cubic-bezier(.6,0,.4,1)' })
    .finished.then(fim, fim);
}

/* Sacudir uma janela pela barra de título minimiza todas as outras. Sacudir de novo traz de volta. */

let sacudidas: string[] = [];

// Conta as viradas de direção (de pelo menos 30 px) do arraste: quatro em um segundo é sacudir.
function medirSacudida(j: Janela) {
  let dir = 0;
  let extremo = Number.NaN;
  const viradas: number[] = [];
  let feito = false;
  return (x: number) => {
    if (feito) return;
    if (Number.isNaN(extremo)) {
      extremo = x;
      return;
    }
    if (!dir) {
      if (Math.abs(x - extremo) >= 30) {
        dir = Math.sign(x - extremo);
        extremo = x;
      }
      return;
    }
    if ((x - extremo) * dir > 0) {
      extremo = x;
      return;
    }
    if (Math.abs(x - extremo) < 30) return;
    dir = -dir;
    extremo = x;
    const agora = performance.now();
    viradas.push(agora);
    while (agora - viradas[0] > 1000) viradas.shift();
    if (viradas.length < 4) return;
    feito = true;
    sacudir(j);
  };
}

function sacudir(j: Janela) {
  const outras = visiveis().filter((o) => o.id !== j.id);
  if (outras.length) {
    sacudidas = outras.map((o) => o.id);
    for (const o of outras) minimizar(o.id);
    // Espera soltar a janela: o agente não espia de trás de uma janela em movimento.
    window.setTimeout(
      () => dica('sacudida', null, 'Você sacudiu tanto que as outras janelas caíram no Dock. Sacuda de novo para elas voltarem.', []),
      1500,
    );
    return;
  }
  const voltam = sacudidas.map((id) => janelas.get(id)).filter((o): o is Janela => !!o?.aberta && o.min && o.area === areaAtual);
  sacudidas = [];
  for (const o of voltam) restaurar(o);
  if (voltam.length) focar(j.id);
}

/* Sete cliques no relógio: ele volta no tempo até 2018, o ano do TCC (o ArteAqui). */

const relogioEl = $('[data-relogio]')!;
let cliquesRelogio = 0;
let timerRelogio = 0;

relogioEl.addEventListener('click', () => {
  cliquesRelogio += 1;
  window.clearTimeout(timerRelogio);
  timerRelogio = window.setTimeout(() => (cliquesRelogio = 0), 700);
  if (cliquesRelogio < 7 || viajandoNoTempo) return;
  cliquesRelogio = 0;
  voltarNoTempo();
});

function voltarNoTempo() {
  const destino = 2018;
  let ano = new Date().getFullYear();
  viajandoNoTempo = true;
  relogioEl.classList.add('voltando');
  const voltar = () => {
    viajandoNoTempo = false;
    relogioEl.classList.remove('voltando');
    relogio();
  };
  const chegou = () => {
    relogioEl.textContent = `${destino}`;
    const tcc = porSlug.get('arteaqui');
    pinguimDiz(
      tcc
        ? `Voltamos para ${destino}! Achei um TCC de faculdade por aqui: o ${tcc.titulo}.`
        : `Voltamos para ${destino}! Nada para ver por aqui. O futuro é mais interessante.`,
      [
        ...(tcc ? [{ rotulo: 'Ver o TCC', acao: () => (esconderPinguim(true), voltar(), executar(`projeto:${tcc.slug}`)) }] : []),
        { rotulo: 'Voltar para o presente', acao: () => (voltar(), falar('De volta. Tudo como você deixou.', [], 2600)) },
      ],
      null,
      `Ano de ${destino}`,
      tcc ? `projeto:${tcc.slug}` : null,
    );
    window.setTimeout(() => viajandoNoTempo && voltar(), 12_000);
  };
  if (semMovimento()) {
    chegou();
    return;
  }
  const passo = () => {
    relogioEl.textContent = `${ano}`;
    if (ano <= destino) {
      chegou();
      return;
    }
    ano -= 1;
    window.setTimeout(passo, 160);
  };
  passo();
}

/* Datas especiais: neve em dezembro e uma fala do agente em alguns dias do ano. */

function nevar() {
  const neve = document.createElement('div');
  neve.className = 'neve';
  for (let i = 0; i < 70; i++) {
    const floco = document.createElement('i');
    const t = 2 + Math.random() * 4;
    floco.style.cssText =
      `left:${Math.random() * 100}%;width:${t}px;height:${t}px;` +
      `animation-duration:${8 + Math.random() * 10}s;animation-delay:${-Math.random() * 18}s;--vento:${Math.round(Math.random() * 80 - 40)}px`;
    neve.append(floco);
  }
  $('.papel')!.append(neve);
}

function datasEspeciais(hoje = new Date()) {
  const d = hoje.getDate();
  const m = hoje.getMonth() + 1;
  const a = hoje.getFullYear();
  if (m === 12) nevar();
  const idade = a - 2026;
  const falas: [boolean, string, string][] = [
    [m === 1 && d === 1, 'ano-novo', `Feliz ${a}! Resolução do agente: espionar menos e mostrar mais projetos.`],
    [m === 4 && d === 1, 'mentira', 'Hoje é 1º de abril, mas pode confiar: tudo neste portfólio é verdade. Até o pinguim.'],
    [m === 10 && d === 5 && idade > 0, 'aniversario', `O GuiOs faz ${idade} ${idade === 1 ? 'ano' : 'anos'} hoje! Ele foi ligado pela primeira vez em 5 de outubro de 2026.`],
    [m === 10 && d === 31, 'halloween', 'Doces ou travessuras? Travessura: o Campo Minado está cheio de minas. Doce: os projetos não têm nenhuma.'],
    [m === 12 && (d === 24 || d === 25), 'natal', 'Feliz Natal! Eu pedi uma caixa de papelão nova. O Guilherme pediu que você visse os projetos.'],
    [hoje.getDay() === 5 && d === 13, 'sexta13', 'Sexta-feira 13. Se for jogar Campo Minado hoje, vá com calma.'],
  ];
  const fala = falas.find(([vale]) => vale);
  if (!fala) return;
  // O agente tenta algumas vezes: na hora em que o sistema liga, ele ainda não pode aparecer.
  let tentativas = 0;
  const t = window.setInterval(() => {
    if (dicasVistas.has(fala[1]) || ++tentativas > 12) window.clearInterval(t);
    else dica(fala[1], null, fala[2], []);
  }, 5000);
}

datasEspeciais();

/* A aba chama de volta quando a pessoa sai, e o agente comenta se ela demorou. */

let saiuEm = 0;
let tituloAntes = '';

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    saiuEm = Date.now();
    tituloAntes = document.title;
    document.title = '🐧 Psiu… volta aqui!';
    return;
  }
  if (tituloAntes) document.title = tituloAntes;
  if (saiuEm && Date.now() - saiuEm > 30_000)
    window.setTimeout(() => dica('voltou', null, 'Voltou! Enquanto você estava fora, eu vigiei os projetos. Ninguém mexeu em nada.', []), 800);
});

/* Um recado para quem abre o DevTools, com uma função de verdade: contratar(). */

function contratarPeloConsole() {
  preencherEmail('Proposta de trabalho', 'Olá, Guilherme! Vi seu portfólio (e o console dele) e queria conversar sobre uma oportunidade.');
  return '📨 Abrindo o Correio com a proposta…';
}

(window as unknown as { contratar: () => string }).contratar = contratarPeloConsole;

console.log(
  '%c' +
    [
      '    .----.',
      '    | ■■ |    Olá, dev! Você abriu o DevTools.',
      '    |  ▼ |    O agente Kernel aprova a curiosidade.',
      '   /|  ┃ |\\',
      `  ( |  ┃ | )  Este sistema é feito à mão, sem framework de interface e sem rastreadores.`,
      `    '----'    O código dele é público: ${dados.github}`,
      '    _/  \\_    Gostou? Digite contratar() aqui mesmo.',
    ].join('\n'),
  'font: 12px/1.35 ui-monospace, Consolas, monospace; color: #245ddb',
);

/* Terminal: contratar, kill pinguim, tree e yes. */

function contratar() {
  const passos = [
    { texto: 'Analisando o candidato Guilherme…\n', classe: 't-verde', espera: 600 },
    { texto: `  Projetos no portfólio ............ ${dados.projetos.length}  ✔\n`, espera: 380 },
    { texto: '  Disfarce de caixa de papelão ... testado  ✔\n', espera: 380 },
    { texto: '  Café ............................. aceita  ✔\n', espera: 600 },
    { texto: 'Resultado: APROVADO. Abrindo o Correio com a proposta…\n\n', classe: 'ok', espera: 600 },
  ];
  digitarNoTerminal(passos);
  const total = passos.reduce((s, p) => s + p.espera, 0);
  window.setTimeout(
    () => preencherEmail('Proposta de trabalho', 'Olá, Guilherme! Passei pelo seu portfólio e queria conversar sobre uma oportunidade.'),
    total,
  );
}

function matarPinguim() {
  digitarNoTerminal([
    { texto: 'Enviando SIGTERM para o agente Kernel…\n', espera: 700 },
    { texto: 'kill: o agente ignorou o sinal. Agentes secretos não têm PID.\n\n', classe: 'erro' },
  ]);
  window.setTimeout(() => pinguimDiz('Tentou me encerrar? Isso vai para o meu relatório.', [], janelas.get('terminal')!.el), 1200);
}

function tree() {
  const ocultos = 'ocultos' in raiz.dataset;
  let dirs = 0;
  let arqs = 0;
  let html = '<b class="t-azul">~</b>\n';
  const andar = (c: string[], recuo: string) => {
    const itens = listar(c, ocultos);
    itens.forEach((i, n) => {
      const ultimo = n === itens.length - 1;
      html += `${recuo}${ultimo ? '└── ' : '├── '}${i.dir ? `<b class="t-azul">${esc(i.nome)}</b>` : esc(i.nome)}\n`;
      if (i.dir) {
        dirs += 1;
        andar([...c, i.nome], recuo + (ultimo ? '    ' : '│   '));
      } else arqs += 1;
    });
  };
  andar([], '');
  escreverHtml(`${html}\n${dirs} diretórios, ${arqs} arquivos\n\n`);
}

function yes(texto: string) {
  const linha = `${texto.trim() || 'y'}\n`;
  digitarNoTerminal([
    ...Array.from({ length: 12 }, () => ({ texto: linha.repeat(5), espera: 70 })),
    { texto: '^C\n', classe: 'erro', espera: 300 },
    { texto: `${sortear(LEMBRETES)}\n\n`, classe: 't-azul' },
  ]);
}
