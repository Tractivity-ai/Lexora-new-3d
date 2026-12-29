'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './FinalScene.module.css';
import motion from './Walkthrough.module.css';
import TitleLines, { missionLines } from './TitleLines';
import LandingNavigation, { cinematicHome } from './LandingNavigation';
import { filmPlayback } from './filmPlayback';

/*
  The last scene: one unbroken camera shot. The lady dissolves while the seated statue builds, the partners' plates rise,
  sink as the lectern rises, the camera turns to the door, reads Contact Lexora and the doors open. The footage is five
  clips chained from each other's real last frame and scrubbed by scroll on one canvas, with no fades between them.
  u maps the measured scroll span onto the original cue timeline; u = 0 is the lady frame the Walkthrough ends on.
*/


const CONTACT = {
  phone: '7066593546',
  phoneShown: '70665 93546',
  address: '56, Opposite Kumbhalkar College, Ganeshpeth, Nagpur 440018',
};
// Posts to the enquiry route, which emails the firm.
const FORM_ENDPOINT = '/api/enquiry';

const SEQ = { n: 469, w: 1920, h: 1080 };
// Cue position to frame. Slow where the words must be read (plates, open ledger), quicker on the pure camera moves.
const PACE = [[0,0],[35,15],[52,29],[68,40],[122,62],[230,106],[317,148],[440,210],[585,331],[660,393],[800,468]];
const END_U = 800;

const PARTNERS = [['Adv. Shahid Raza', 'Senior Partner', 'shahid'], ['Adv. Shreyash Kumbhalkar', 'Founding Partner', 'shreyash'], ['Adv. Adesh Thakur', 'Founding Partner', 'adesh']];
const INSIGHTS = [['Cheque bounce and Section 138', '/practice-areas/banking'], ['Tenant and landlord rights', '/practice-areas/property'], ['RERA complaints for home buyers', '/practice-areas/real-estate'], ['How to draft a legal notice', '/blogs']];

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Monotone cubic through PACE so the tempo changes between knots are gentle, never a kink.
const SLOPE = (() => {
  const n = PACE.length, d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((PACE[i + 1][1] - PACE[i][1]) / (PACE[i + 1][0] - PACE[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return m;
})();
function frameAt(u) {
  if (u <= 0) return 0;
  if (u >= END_U) return SEQ.n - 1;
  let i = 0;
  while (i < PACE.length - 2 && u > PACE[i + 1][0]) i++;
  const [x0, y0] = PACE[i], [x1, y1] = PACE[i + 1], h = x1 - x0, t = (u - x0) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * SLOPE[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * SLOPE[i + 1];
}

function EnquiryForm({ onClose }) {
  const [state, setState] = useState('idle');
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get('website')) return;
    setState('sending');
    try {
      if (FORM_ENDPOINT) {
        const response = await fetch(FORM_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ name: data.get('name'), phone: data.get('phone'), matter: data.get('matter') }),
        });
        if (!response.ok) throw new Error('send failed');
      }
      setState('sent');
    } catch {
      setState('error');
    }
  }
  return (
    <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Book a consultation">
      <button className={styles.scrim} type="button" aria-label="Close" onClick={onClose} />
      <div className={styles.sheet}>
        <button className={styles.close} type="button" onClick={onClose} aria-label="Close">Close</button>
        {state === 'sent' ? (
          <div role="status">
            <span className={styles.kicker}>Request received</span>
            <h3 className={styles.sheetTitle}>Thank you.</h3>
            <p className={styles.sheetText}>A member of the firm will call you back.</p>
            <button className={styles.primary} type="button" onClick={onClose}>Done</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <span className={styles.kicker}>Book a consultation</span>
            <h3 className={styles.sheetTitle}>Tell us briefly what you need.</h3>
            <label>Name<input name="name" type="text" autoComplete="name" required maxLength={80} /></label>
            <label>Phone<input name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} /></label>
            <label>What is it about?<textarea name="matter" rows={3} required maxLength={600} /></label>
            <input className={styles.trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            <button className={styles.primary} type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending' : 'Request a call back'}</button>
            {state === 'error' && <p className={styles.sheetText} role="alert">That did not send. Please try WhatsApp or call.</p>}
          </form>
        )}
      </div>
    </div>
  );
}


export default function FinalScene() {
  const section = useRef(null);
  const stage = useRef(null);
  const cv = useRef(null);
  const [open, setOpen] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    if (reduced) return undefined;
    const root = stage.current, sec = section.current, canvas = cv.current;
    if (!root || !sec || !canvas) return undefined;

    let span = 1, shown = -1, vw = 0, vh = 0, top0 = 0;
    let player;
    const pump = () => {
      if (target < -245 || player) return;
      back.dataset.prime = 'true';
      player = filmPlayback('end', (movie, frame) => {
        shown = frame;
        root.dataset.frame = String(frame + 1);
        const portrait = vh > vw * 1.1;
        const cover = Math.max(canvas.width / SEQ.w, canvas.height / SEQ.h);
        const glide = smooth(24, 56, shown);
        const sc = portrait ? lerp(cover, canvas.width / SEQ.w, glide) : cover;
        const dw = SEQ.w * sc, dh = SEQ.h * sc;
        const oy = portrait ? lerp((canvas.height-dh)/2, 104*canvas.width/vw, glide) : (canvas.height-dh)/2;
        const ox = lerp(Math.min(0, Math.max(canvas.width-dw, canvas.width/2-dw*.38)), (canvas.width-dw)/2, glide);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#080706';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(movie,ox,oy,dw,dh);
        wake();
      }, () => setReduced(true));
    };

    const back = root.querySelector('[data-back]');
    const cta = root.querySelector('[data-cta]');
    const contact = cta.firstElementChild;
    const head = root.querySelector('[data-head]');
    const copies = [...root.querySelectorAll('[data-copy]')].map((el) => ({ el, w: el.dataset.copy.split(',').map(Number) }));

    // The Mission copy is already visible at the shared frame. Do not replay it here.
    function reveal(el, visible, progress) {
      const hidden = visible ? 'false' : 'true';
      if (el.getAttribute('aria-hidden') !== hidden) el.setAttribute('aria-hidden', hidden);
      if (visible) el.style.setProperty('--drift', (-smooth(0, 1, progress) * (vw < 768 ? 6 : 16)).toFixed(2) + 'px');
    }

    const measure = () => {
      vw = root.clientWidth; vh = root.clientHeight;
      const dpr = Math.min(vw < 768 ? 2 : 1.5, window.devicePixelRatio || 1);
      span = Math.max(1, sec.offsetHeight - vh);
      top0 = sec.getBoundingClientRect().top + window.scrollY;
      if (canvas.width === Math.round(vw*dpr) && canvas.height === Math.round(vh*dpr)) return;
      const old = document.createElement('canvas'); old.width = canvas.width; old.height = canvas.height;
      if (shown >= 0) old.getContext('2d').drawImage(canvas,0,0);
      canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
      if (shown >= 0) canvas.getContext('2d').drawImage(old,0,0,canvas.width,canvas.height);
      player?.redraw();
    };
    const draw = index => {
      root.dataset.requestedFrame = String(Math.round(index)+1);
      player?.request(index);
    };

    let target = 0, current = 0, lastNow = 0, raf = 0;
    const onScroll = () => {
      target = ((window.scrollY - top0) / span) * END_U;
      root.style.visibility = target < 0 ? 'hidden' : 'visible';
      if (target < 0) {
        if (head.style.visibility === 'visible') {
          head.style.visibility = cta.style.visibility = 'hidden';
          for (const {el} of copies) el.style.visibility = 'hidden';
        }
        current = 0; pump();
        if (target >= -245 && shown !== 0) wake();
        return;
      }
      pump();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const wake = () => { if (!raf && target >= -245 && (target >= 0 || shown !== 0)) raf = requestAnimationFrame(tick); };
    function tick(now) {
      raf = 0;
      const dt = Math.min(.05, (now - (lastNow || now - 16)) / 1000); lastNow = now;
      const goal = Math.min(END_U, Math.max(0, target));
      const d = goal - current;
      current = Math.abs(d) < .02 ? goal : current + d * (1 - Math.exp(-dt * (vw < 768 ? 19 : 12.64)));
      const u = current;

      back.style.opacity = '1';
      // Prime the first image while this section is still off-screen. Its fallback remains
      // visible if a fast scroll outruns decoding, so the two sticky stages cannot expose a gap.
      draw(frameAt(Math.max(0,u)));

      root.style.visibility = target < 0 ? 'hidden' : 'visible';
      head.style.visibility = target < 0 ? 'hidden' : 'visible';
      head.style.opacity = '1';
      root.style.setProperty('--mission-shade', (1 - smooth(32, 68, Math.max(0, shown))).toFixed(3));

      let copyU = u;
      if (shown >= 0 && Math.abs(shown - frameAt(u)) > 4) {
        let low = 0, high = END_U;
        for (let i=0;i<12;i++) {const mid=(low+high)/2;if(frameAt(mid)<shown)low=mid;else high=mid;}
        copyU=(low+high)/2;
      }
      const active = copyU < 122 ? 0 : copyU < 317 ? 1 : copyU < 585 ? 2 : 3;
      const paused = Math.abs(goal-current) <= .02;
      for (const [index, { el, w }] of copies.entries()) {
        const raw = smooth(w[0], w[1], copyU) * (1 - smooth(w[2], w[3], copyU));
        let v = active === index ? (paused ? 1 : Math.max(.78,raw)) : 0;
        // The text follows the presented transformation, not a separate scroll threshold.
        if (shown >= 0 && shown < 100) {
          if (index === 0) v = 1 - smooth(22, 34, shown);
          else if (index === 1) v = vw < 768 ? smooth(44, 57, shown) : smooth(34, 46, shown);
        }
        el.style.setProperty('--v', v.toFixed(3));
        el.style.visibility = v < .002 || target < 0 ? 'hidden' : 'visible';
        el.style.pointerEvents = v > .6 ? 'auto' : 'none';
        if (el.inert !== (v <= .58)) el.inert = v <= .58;
        if (index !== 0) reveal(el, target >= 0 && v > .002, (copyU - w[0]) / (w[3] - w[0]));
      }
      const c = active === 3 ? (paused ? 1 : Math.max(.78,smooth(560,610,copyU))) : 0;
      cta.style.setProperty('--c', c.toFixed(3));
      if (cta.inert !== (c <= .58)) cta.inert = c <= .58;
      reveal(contact, target >= 0 && c > .002, (copyU - 585) / (END_U - 585));
      cta.style.visibility = c < .002 || target < 0 ? 'hidden' : 'visible';

      if (target >= 0 && Math.abs(goal - current) > .02) raf = requestAnimationFrame(tick); else lastNow = 0;
    }
    const onResize = () => { measure(); onScroll(); };
    measure();
    onScroll();
    pump();
    current = Math.min(END_U,Math.max(0,target));

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      player?.dispose();
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [reduced]);

  const wa = 'https://wa.me/91' + CONTACT.phone;
  const ctaBody = (
    <div className={styles.ctaInner + ' ' + motion.motion}>
      <span className={styles.kicker}>Contact</span>
      <h2 className={styles.title}><TitleLines lines={['Contact Lexora.']} /></h2>
      <p className={styles.lead} data-detail="">Tell us what you are facing. We will tell you where you stand.</p>
      <div className={styles.actions} data-actions="">
        <a className={styles.primary} href="/contact">Contact Lexora</a>
        <button type="button" className={styles.secondary} onClick={() => setOpen(true)}>Book a consultation</button>
        <a className={styles.secondary} href={wa} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className={styles.secondary} href={'tel:+91' + CONTACT.phone}>Call {CONTACT.phoneShown}</a>
      </div>
      <p className={styles.address} data-detail="">{CONTACT.address}</p>
    </div>
  );

  if (reduced) {
    return (
      <section className={styles.reduced} aria-label="The partners, insights and contact">
        <div className={styles.reducedCta}>
          <span className={styles.kicker}>The partners</span>
          <ul className={styles.list}>{PARTNERS.map(([n, r, slug]) => <li key={n}><a href={"/team#" + slug}>{n}</a><i>{r}</i></li>)}</ul>
          <div className={styles.actions}><a href="/team" className={styles.primary}>Meet our partners</a></div>
        </div>
        <div className={styles.reducedCta}>
          <span className={styles.kicker}>Insights</span>
          <h2 className={styles.title}>Plain answers to real questions.</h2>
          <ul className={styles.list}>{INSIGHTS.map(([t, href]) => <li key={t}><a href={href}>{t}</a></li>)}</ul>
          <div className={styles.actions}><a href="/blogs" className={styles.primary}>Read our blogs</a></div>
        </div>
        <div className={styles.reducedCta}>{ctaBody}</div>
        {open && <EnquiryForm onClose={() => setOpen(false)} />}
        <footer className={styles.footer}>Lexora Advocates &amp; Consultants, Nagpur</footer>
      </section>
    );
  }

  return (
    <>
      <section ref={section} className={styles.section} aria-label="The partners, insights and contact">
        <div ref={stage} className={styles.stage + ' ' + motion.closing} data-phase="film">
          <div data-back className={styles.back} aria-hidden="true" />
          <canvas ref={cv} className={styles.cv} aria-hidden="true" />
          <div className={styles.shade} aria-hidden="true" />
          <div className={styles.grain} aria-hidden="true" />
          <header data-head className={styles.header}>
            <a href={cinematicHome} aria-label="Lexora home"><img className={styles.headLogo} width="960" height="200" src="/media/logo.png" alt="Lexora Advocates & Consultants" /></a>
            <LandingNavigation active={cinematicHome} /><a className={styles.pill} href="/contact">Speak with us</a>
          </header>
          <article data-copy="-20,-5,110,145" data-continuation="" className={`${styles.copy} ${styles.missCopy} ${motion.motion}`}>
            <span className={styles.kicker}>Mission and vision</span>
            <h2 className={styles.title}><TitleLines lines={missionLines} /></h2>
            <ul className={styles.list}><li>Compliance, clear communication and time-bound delivery</li><li>Litigation-backed, practically enforceable advice</li></ul>
            <div className={styles.actions} data-actions=""><a className={styles.primary} href="/firm#firm-approach">Discover our approach</a></div>
          </article>
          <article data-copy="110,145,300,335" className={`${styles.copy} ${styles.copyTop} ${motion.motion}`}>
            <span className={styles.kicker}>The partners</span>
            <h2 className={styles.title}><TitleLines lines={['The people you','will deal with.']} /></h2>
            <ul className={styles.list}>{PARTNERS.map(([n, r, slug]) => <li key={n}><a href={"/team#" + slug}>{n}</a><i>{r}</i></li>)}</ul>
            <div className={styles.actions} data-actions=""><a className={styles.primary} href="/team">Meet our partners</a></div>
          </article>
          <article data-copy="300,335,560,610" className={styles.copy + ' ' + motion.motion}>
            <span className={styles.kicker}>Insights</span>
            <h2 className={styles.title}><TitleLines lines={['Plain answers to','real questions.']} /></h2>
            <ul className={styles.list}>{INSIGHTS.map(([t, href]) => <li key={t}><a href={href}>{t}</a></li>)}</ul>
            <div className={styles.actions} data-actions=""><a className={styles.primary} href="/blogs">Read our blogs</a></div>
          </article>
          <div data-cta className={styles.cta}>{ctaBody}</div>
        </div>
      </section>
      {open && <EnquiryForm onClose={() => setOpen(false)} />}
      <footer className={styles.footer}>
        <span>Lexora Advocates &amp; Consultants, Nagpur</span>
        <span>{CONTACT.address}</span>
      </footer>
    </>
  );
}
