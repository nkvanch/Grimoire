// The Guide's action spiral (see guide-spiral.css). Each h2[data-line] in the shown app's guide (#guide-phone or #guide-desktop, by
// the Phone / Desktop switch; #guide-full on a page with one guide) becomes a card: its title, the line, and the picture named by
// data-shot. Scrolling turns the helix; clicking the card in front opens that section's text. The switch rebuilds it for the other app.
{
  const sec = document.querySelector('.spiral');
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pick = () => document.getElementById(root.dataset.app === 'desktop' ? 'guide-desktop' : 'guide-phone') || document.getElementById('guide-full');
  let stop = null;
  if (sec && !reduce && pick()) {
    stop = start(pick());
    addEventListener('appchange', () => { stop(); stop = start(pick()); });
  }

  function start(full) {
    const off = new AbortController(), on = { signal: off.signal };
    const heads = [...full.querySelectorAll('h2[data-line]')];
    const n = heads.length;
    const STEP = 30;              // degrees between cards round the spine: close enough that the spiral reads as one turning thing
    const world = sec.querySelector('.world'), count = sec.querySelector('.count'), spine = sec.querySelector('.spine');
    const dust = sec.querySelector('.dust'), grid = sec.querySelector('.grid');
    const dlg = document.querySelector('dialog.guide-detail'), body = dlg.querySelector('.body');
    root.classList.add('spiral-on');
    sec.classList.toggle('wide', full.dataset.wide !== undefined);   // desktop pictures are wide: wider cards
    sec.style.setProperty('--n', n);
    full.open = false;

    const cards = heads.map((h, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'card';
      if (h.dataset.pos) b.dataset.pos = h.dataset.pos;
      const img = document.createElement('img');
      img.src = h.dataset.shot; img.alt = ''; img.loading = 'eager'; img.decoding = 'async';   // all loaded up front: a picture appearing mid-turn looked like a jump
      const t = document.createElement('span'); t.className = 't'; t.textContent = h.textContent;
      const l = document.createElement('span'); l.className = 'l'; l.textContent = h.dataset.line;
      const hint = document.createElement('span'); hint.className = 'h'; hint.textContent = matchMedia('(hover: hover)').matches ? 'Click for details' : 'Tap for details';
      b.append(img, t, l, hint);
      b.setAttribute('aria-label', `${h.textContent}. ${h.dataset.line}`);
      b.addEventListener('click', () => (Math.abs(i - shown) < 0.5 ? open(h) : goTo(i)));
      world.append(b);
      return b;
    });
    // dust: scattered once round the spine at every depth; only its container moves, so a frame costs one transform
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const specks = [];
    for (let k = 0; k < 70; k++) {
      const a = rnd() * Math.PI * 2, r = 260 + rnd() * 1100, y = -900 + rnd() * (1800 + n * 120), s = 1.5 + rnd() * 3;
      const d = document.createElement('i');
      if (rnd() < 0.3) d.className = 'r';
      d.style.cssText = `width:${s}px;height:${s}px;opacity:${(0.25 + rnd() * 0.55).toFixed(2)};` +
        `transform:translate3d(${(Math.cos(a) * r).toFixed(0)}px,${y.toFixed(0)}px,${(Math.sin(a) * r).toFixed(0)}px)`;
      dust.append(d);
      specks.push(d);
    }
    const nodes = heads.map(() => { const d = document.createElement('div'); d.className = 'node'; world.append(d); return d; });

    const per = () => (sec.offsetHeight - innerHeight) / Math.max(1, n - 1);
    const radius = () => (innerWidth < 600 ? Math.min(170, innerWidth * 0.42) : 360);
    function progress() {
      const r = sec.getBoundingClientRect();
      return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight))) * (n - 1);
    }
    function goTo(i) { scrollTo({ top: sec.offsetTop + i * per(), behavior: 'smooth' }); }

    function draw() {
      const p = shown, R = radius();
      const back = `translateZ(${-R}px)`;   // the helix sits behind the screen: the front card is at true size, the rest go back into depth
      spine.style.transform = back;
      dust.style.transform = `translateZ(${-R}px) translateY(${(-p * 120).toFixed(1)}px) rotateY(${(-p * STEP * 0.3).toFixed(2)}deg)`;
      grid.style.transform = `translateY(${((p * 160) % 100).toFixed(1)}px)`;   // the floor runs toward the viewer, one tile in a loop
      cards.forEach((c, i) => {
        const d = i - p, a = d * STEP, ad = Math.abs(d);
        const w = c.offsetWidth, h = c.offsetHeight, rise = h * 0.42;
        // round the spine, then turned half-way back toward the viewer so cards behind it still show their faces
        c.style.transform = `${back} translate(${-w / 2}px, ${-h / 2 + d * rise}px) rotateY(${a}deg) translateZ(${R}px) rotateY(${-a * 0.5}deg)`;
        c.style.zIndex = 100 - Math.round(ad * 10);
        // a card that has passed the front fades as it leaves, so the next one never pops in front of a solid card
        c.style.opacity = Math.min(1, Math.max(0, d < 0 ? 1 + d * 1.5 : 4.5 - d)).toFixed(3);
        c.style.setProperty('--dim', Math.min(0.7, ad * 0.2).toFixed(3));
        c.style.setProperty('--hint', Math.max(0, 1 - ad * 2.5).toFixed(3));
        c.style.visibility = ad > 4.5 ? 'hidden' : 'visible';
        c.tabIndex = ad < 0.5 ? 0 : -1;
        nodes[i].style.transform = `${back} translateY(${d * rise}px) scale(${ad < 0.5 ? 1.3 : 0.8})`;
        nodes[i].style.opacity = Math.max(0.15, 1 - ad * 0.35).toFixed(3);
      });
      const cur = Math.round(p);
      count.innerHTML = '';
      const b = document.createElement('b'); b.textContent = `${cur + 1} of ${n}`;
      count.append(b, ` · ${heads[cur].textContent}`);
    }

    function open(h) {
      body.replaceChildren(h.cloneNode(true));
      for (let x = h.nextElementSibling; x && x.tagName !== 'H2'; x = x.nextElementSibling) body.append(x.cloneNode(true));
      body.querySelector('h2').removeAttribute('id');
      dlg.showModal();
      dlg.scrollTop = 0;
    }
    dlg.querySelector('.close').addEventListener('click', () => dlg.close(), on);
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }, on);

    // arrow keys move card by card, only while the spiral fills the screen
    addEventListener('keydown', e => {
      if (dlg.open) return;
      const r = sec.getBoundingClientRect();
      if (r.top > 1 || r.bottom < innerHeight - 1) return;
      const cur = Math.round(progress());
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); goTo(Math.min(n - 1, cur + 1)); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); goTo(Math.max(0, cur - 1)); }
    }, on);

    // The cards glide after the scroll with a soft lag instead of jumping with it, and stop where the scroll stops (no snapping).
    let shown = progress(), last = 0, raf = 0;
    function frame(now) {
      const dt = Math.min(64, now - (last || now)); last = now;
      const t = progress();
      shown += (t - shown) * (1 - Math.exp(-dt / 80));   // whatever the frame rate
      if (Math.abs(t - shown) < 0.0005) shown = t;
      draw();
      raf = shown === t ? 0 : requestAnimationFrame(frame);
      if (!raf) last = 0;
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    addEventListener('scroll', kick, { passive: true, signal: off.signal });
    addEventListener('resize', () => { shown = progress(); draw(); }, on);
    addEventListener('load', draw, on);
    draw();

    // taken down when the switch changes app: listeners, cards, dots and dust go, then the other app's guide is built
    return () => {
      off.abort();
      cancelAnimationFrame(raf);
      cards.concat(nodes, specks).forEach((el) => el.remove());
      full.open = true;
    };
  }
}
