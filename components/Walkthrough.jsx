'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './Walkthrough.module.css';
import TitleLines, { missionLines } from './TitleLines';
import { DIS_TITLE, DIS_BODY, DIS_ACK } from './disclaimerText';
import LandingNavigation, { cinematicHome } from './LandingNavigation';
import { filmPlayback, WALK_JOIN, WALK_OFFSET, WALK_LAST } from './filmPlayback';

const SOURCE_LAST = 1387;
const COURT_STILL = 210;
const SHADE = .92;
const sourceUrl = (set, index) => index === 0 || index === COURT_STILL ? '/cinematic/turnA/s' + index + '.webp' : '/cinematic/' + (index === 868 ? 'v22' : 'v19-polish') + '/' + set + '/' + String(index).padStart(4, '0') + '.webp';

// Portrait framing follows the traveller, including the turn into the Firm.
const focus = [
  .48,.49,.51,.51,.50,.50, .50,.50,.50,.50,.50,.50,
  .49,.50,.51,.49,.50,.49, .54,.53,.49,.47,.49,.54,
  .58,.57,.57,.56,.53,.52, .51,.50,.50,.51,.56,.65,
  .68,.66,.64,.64,.65,.66, .69,.71,.70,.64,.53,.43,
  .31,.30,.28,.32,.37,.41, .42,.39,.38,.38,.38,
];

// Smooth interpolation through measured 24-frame subject positions.
function subjectX(frame) {
  const n = Math.floor(frame/24), t = frame/24 - n;
  const a = focus[Math.max(0,n-1)], b = focus[n], c = focus[n+1], d = focus[n+2] ?? c;
  return b + .5*t*((c-a) + t*((2*a-5*b+4*c-d) + t*(3*(b-c)+d-a)));
}

// Give faster turns more scroll distance without stopping at chapter boundaries.
function walkFrame(progress) {
  const f = WALK_LAST * progress;
  const pace = (center, width) => {
    const x = (f-center)/width;
    return Math.abs(x) >= 1 ? 0 : width*x*(1-x*x)**3;
  };
  return Math.round(f - .12*pace(75,70) + .07*pace(192,36) - .09*pace(341,56)
    - .08*pace(547,44) - .08*pace(820,64) + .07*pace(1060,52)
    - .10*pace(1130,56));
}

// Intro timing, in ms, counted from "I agree".
const GATE_OUT = 350;
const LOGO_HOLD = 480;
const TRAVEL = 520;

// Film frames where one clip ends and the next begins (pair lo, lo+1): never blended.
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function Gate({ onAgree, leaving }) {
  const gate = useRef(null);
  const [no, setNo] = useState(false);
  useEffect(() => {
    const dialog = gate.current;
    dialog.removeEventListener('click', dialog.captureChoice);
    const choice = dialog.earlyChoice;
    delete dialog.earlyChoice;
    delete dialog.captureChoice;
    if (choice === 'accept') queueMicrotask(onAgree);
    if (choice === 'exit') setNo(true);
    dialog.focus({ preventScroll: true });
    function trap(event) {
      if (event.key !== 'Tab') return;
      const controls = [...dialog.querySelectorAll('button,[tabindex="0"]')];
      if (!controls.length) return;
      const first = controls[0], last = controls.at(-1), active = document.activeElement;
      if (!controls.includes(active) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    dialog.addEventListener('keydown', trap);
    return () => dialog.removeEventListener('keydown', trap);
  }, []);
  return (
    <div id="gate" ref={gate} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Disclaimer and user acknowledgement" data-leaving={leaving || undefined}>
      <div className="gbox">
        <img className="glogo" width="960" height="200" src="/media/logo.png" alt="Lexora Advocates and Consultants" />
        <h2 className="gateTitle">{DIS_TITLE}</h2>
        <div className="gscroll" tabIndex={0}>
          {DIS_BODY.map((r, i) => r[0] === 'h' ? <h3 key={i}>{r[1]}</h3> : <p key={i} className={r[0] === 'c' ? undefined : 'gn'}>{r[1]}</p>)}
        </div>
        <p className="gack">{DIS_ACK}</p>
        {no ? <p className="gno" role="status">You have chosen not to proceed. Please close this window to exit the website.</p> : (
          <div className="gbtn">
            <button type="button" data-choice="accept" onClick={onAgree} disabled={leaving}>I AGREE</button>
            <button type="button" data-choice="exit" className="alt" onClick={() => { setNo(true); gate.current.focus(); }}>I DISAGREE / EXIT</button>
          </div>
        )}
      </div>
      {/* The server-rendered buttons can receive a click before React is ready. */}
      <script dangerouslySetInnerHTML={{ __html: `(function(dialog) {
        dialog.captureChoice = function(event) {
          if (!event.isTrusted || !event.target.matches('button[data-choice]')) return;
          dialog.earlyChoice = event.target.dataset.choice;
        };
        dialog.addEventListener('click', dialog.captureChoice);
      })(document.currentScript.parentElement)` }} />
    </div>
  );
}

function Line({ children }) {
  return children;
}
function SceneActions({ primary, secondary }) {
  return <div className={styles.actions + ' ' + styles.sceneActions}>
    <a className={styles.primary} href={primary[0]}>{primary[1]}</a>
    {secondary && <a className={styles.secondary} href={secondary[0]}>{secondary[1]}</a>}
  </div>;
}

function HeroCopy() {
  return <>
    <span className={styles.kicker}><Line cls={styles.w} i={0}>Lexora Advocates &amp; Consultants, Nagpur</Line></span>
    <h1 className={styles.title}><TitleLines lines={["Committed to","protecting your","rights with precision","and dedication."]} /></h1>
    <SceneActions primary={["/practice-areas", "Explore practice areas"]} secondary={["/contact", "Speak with us"]} />
  </>;
}

function MidCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.mw} i={0}>Counsel in every room</Line></p>
    <h2 className={styles.title}><TitleLines lines={["From the first","hearing to the","final order."]} /></h2>
    <SceneActions primary={["/practice-areas", "View practice areas"]} />
  </>;
}

function CourtCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>Litigation</Line></p>
    <h2 className={styles.title}><TitleLines lines={["Prepared for","the hearing","long before it."]} /></h2>
    <ul>
      <li style={{ '--i': 8 }}><Line cls={styles.cw} i={8} block>Civil, commercial and criminal litigation</Line></li>
      <li style={{ '--i': 9 }}><Line cls={styles.cw} i={9} block>Bombay High Court, Nagpur Bench, district courts and tribunals</Line></li>
      <li style={{ '--i': 10 }}><Line cls={styles.cw} i={10} block>Government, PSU and statutory advisory</Line></li>
    </ul>
    <SceneActions primary={["/practice-areas/litigation", "Explore Litigation"]} secondary={["/practice-areas/government", "Government & PSU"]} />
  </>;
}

function ArbCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>Arbitration</Line></p>
    <h2 className={styles.title}><TitleLines lines={["Not every matter","needs a courtroom."]} /></h2>
    <ul>
      <li style={{ '--i': 8 }}><Line cls={styles.cw} i={8} block>Settlement and conciliation</Line></li>
      <li style={{ '--i': 9 }}><Line cls={styles.cw} i={9} block>Enforcement and challenge of awards</Line></li>
    </ul>
    <SceneActions primary={["/practice-areas/arbitration", "Explore Arbitration & ADR"]} />
  </>;
}

function BankCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>Banking, finance and recovery</Line></p>
    <h2 className={styles.title}><TitleLines lines={["From sanction","to recovery,","in good order."]} /></h2>
    <ul>
      <li style={{ '--i': 8 }}><Line cls={styles.cw} i={8} block>Security and loan documents</Line></li>
      <li style={{ '--i': 9 }}><Line cls={styles.cw} i={9} block>SARFAESI, DRT and DRAT proceedings</Line></li>
      <li style={{ '--i': 10 }}><Line cls={styles.cw} i={10} block>Section 138 cheque matters</Line></li>
    </ul>
    <SceneActions primary={["/practice-areas/banking", "Explore Banking & Recovery"]} />
  </>;
}

function CorpCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>Corporate and MSME advisory</Line></p>
    <h2 className={styles.title}><TitleLines lines={["Contracts that hold."]} /></h2>
    <ul>
      <li style={{ '--i': 8 }}><Line cls={styles.cw} i={8} block>Drafting and vetting</Line></li>
      <li style={{ '--i': 9 }}><Line cls={styles.cw} i={9} block>Labour advisory, compliance and risk assessment</Line></li>
      <li style={{ '--i': 10 }}><Line cls={styles.cw} i={10} block>Retainer advisory</Line></li>
    </ul>
    <SceneActions primary={["/practice-areas/corporate", "Explore Corporate & MSME"]} />
  </>;
}

function FamCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>Family law</Line></p>
    <h2 className={styles.title}><TitleLines lines={["Handled with care."]} /></h2>
    <ul>
      <li style={{ '--i': 8 }}><Line cls={styles.cw} i={8} block>Family law and matrimonial disputes</Line></li>
    </ul>
    <SceneActions primary={["/practice-areas/family", "Explore Family Law"]} />
  </>;
}

function FirmCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>The firm</Line></p>
    <h2 className={styles.title}><TitleLines lines={["Every opinion we","write must stand","the test of law if","challenged tomorrow."]} /></h2>
    <ul>
      <li style={{ '--i': 9 }}><Line cls={styles.cw} i={9} block>Senior partner involvement in all critical matters</Line></li>
      <li style={{ '--i': 10 }}><Line cls={styles.cw} i={10} block>Advice rooted in practical litigation experience</Line></li>
    </ul>
    <SceneActions primary={["/firm", "About the firm"]} />
  </>;
}

function MisCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>Mission and vision</Line></p>
    <h2 className={styles.title}><TitleLines lines={missionLines} /></h2>
    <ul>
      <li style={{ '--i': 9 }}><Line cls={styles.cw} i={9} block>Compliance, clear communication and time-bound delivery</Line></li>
      <li style={{ '--i': 10 }}><Line cls={styles.cw} i={10} block>Litigation-backed, practically enforceable advice</Line></li>
    </ul>
    <SceneActions primary={["/firm#firm-approach", "Discover our approach"]} />
  </>;
}

function PropCopy() {
  return <>
    <p className={styles.caption}><Line cls={styles.cw} i={0}>Property</Line></p>
    <h2 className={styles.title}><TitleLines lines={["Ownership, checked","before it matters."]} /></h2>
    <ul>
      <li style={{ '--i': 8 }}><Line cls={styles.cw} i={8} block>Title verification and legal search reports</Line></li>
      <li style={{ '--i': 9 }}><Line cls={styles.cw} i={9} block>Conveyancing and documentation</Line></li>
      <li style={{ '--i': 10 }}><Line cls={styles.cw} i={10} block>RERA compliance and representation</Line></li>
    </ul>
    <SceneActions primary={["/practice-areas/property", "Explore Property & Land"]} secondary={["/practice-areas/real-estate", "Real Estate & RERA"]} />
  </>;
}

function Still({ index }) {
  return (
    <picture>
      <source media="(max-width: 767px) and (max-aspect-ratio: 4/5)" srcSet={sourceUrl('mobile', index)} />
      <source media="(max-width: 767px)" srcSet={sourceUrl('mobile', index)} />
      <img src={sourceUrl('desktop', index)} alt="" style={{ filter: `brightness(${SHADE})` }} />
    </picture>
  );
}

export default function Walkthrough() {
  const [portrait, setPortrait] = useState(false);
  const [checked, setChecked] = useState(false);
  const [reduced, setReduced] = useState(false);
  // gate: disclaimer open. leaving: disclaimer fading out. intro: logo reveal. travel: logo flies to the header. film: free to scroll.
  const [phase, setPhase] = useState('gate');
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [held, setHeld] = useState(false);
  const loadLogo = useRef(null);
  const headLogo = useRef(null);
  const section = useRef(null);
  const canvas = useRef(null);
  const screen = useRef(null);
  const loadFilm = checked && phase !== 'gate';
  const ok = phase !== 'gate' && phase !== 'leaving';

  useEffect(() => {
    // Keep the deployed session acknowledgement behaviour.
    try { if (sessionStorage.getItem("lx_ok") === "1") { setPhase("film"); setHeld(true); } } catch {}
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    const narrow = matchMedia('(max-width: 767px) and (max-aspect-ratio: 2/3)');
    const orient = () => setPortrait(narrow.matches);
    orient();
    narrow.addEventListener('change', orient);
    setChecked(true);
    return () => {
      narrow.removeEventListener('change', orient);
      preference.removeEventListener('change', sync);
    };
  }, []);

  // Only the disclaimer owns the scroll lock. A swipe can skip the logo.
  useEffect(() => {
    if (phase !== 'gate') return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = previous; };
  }, [phase]);

  useEffect(() => {
    if (phase === 'gate' || phase === 'film') return;
    const skip = () => setPhase('film');
    window.addEventListener('scroll', skip, { passive: true });
    return () => window.removeEventListener('scroll', skip);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'leaving') return;
    const timer = setTimeout(() => setPhase('intro'), GATE_OUT);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'intro') return;
    const timer = setTimeout(() => setHeld(true), LOGO_HOLD);
    return () => clearTimeout(timer);
  }, [phase]);

  function agree() {
    if (phase !== 'gate') return;
    try { sessionStorage.setItem('lx_ok', '1'); } catch {}
    if (reduced) { setPhase('film'); return; }
    setPhase('leaving');
  }

  // Once the logo has held and the opening frames are ready, it travels to the header corner, then hands over to the real header logo.
  useEffect(() => {
    if (phase !== 'intro' || !held || (!ready && !reduced)) return;
    const from = loadLogo.current, to = headLogo.current;
    if (from && to) {
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      from.style.transform = 'translate(' + (b.left - a.left).toFixed(1) + 'px,' + (b.top - a.top).toFixed(1) + 'px) scale(' + (b.width / a.width).toFixed(4) + ')';
    }
    setPhase('travel');
  }, [phase, held, ready, reduced]);
  useEffect(() => {
    if (phase !== 'travel') return;
    const timer = setTimeout(() => setPhase('film'), TRAVEL + 50);
    return () => clearTimeout(timer);
  }, [phase]);

  // Start the film after acknowledgement, while the logo is animating.
  useEffect(() => {
    if (!loadFilm || reduced) return;
    const track = section.current;
    const surface = canvas.current;
    const stage = screen.current;
    const context = surface.getContext('2d', { alpha: false });
    if (!context) { setReady(true); return; }

    let current = 0, target = 0, work = 0, lastTick = 0, displayed = 0;
    let stageWidth = 0, trackTop = 0, trackSpan = 1, readyOnce = false;
    const LAST = SOURCE_LAST;
    const values = new Map();
    const write = (name, value) => {
      if (values.get(name) === value) return;
      values.set(name, value);
      stage.style.setProperty(name, value);
    };
    const flag = (name, value) => { if (stage.dataset[name] !== value) stage.dataset[name] = value; };
    const schedule = () => { if (!work) work = requestAnimationFrame(tick); };
    const release = () => {
      if (!readyOnce) { readyOnce = true; setProgress(100); setReady(true); }
    };
    const player = filmPlayback('walk', (movie, frame) => {
      displayed = frame;
      const w = surface.width, h = surface.height;
      const sw = movie.displayWidth || movie.videoWidth || movie.naturalWidth || movie.width;
      const sh = movie.displayHeight || movie.videoHeight || movie.naturalHeight || movie.height;
      const scale = Math.max(w / sw, h / sh);
      const dw = sw * scale, dh = sh * scale;
      const tracking = 1 - smooth(.78, 1.55, w/h);
      // Both portrait tracks use the same crop computed on the 1920px master.
      const subject = frame < WALK_JOIN ? .5 : subjectX(frame - WALK_OFFSET);
      const center = sw < sh
        ? (subject*1920 - 2*Math.round((subject*1920 - 384)/2)) / 768
        : .5 + (subject-.5)*tracking;
      const x = Math.min(0, Math.max(w-dw, w/2 - dw*center));
      context.drawImage(movie, x, (h-dh)/2, dw, dh);
      flag('painted','yes');
      write('--film-ready','1');
      release();
      schedule();
    }, () => setReduced(true), portrait);
    const timeout = setTimeout(release, 1500);
    function onScroll() {
      target = clamp01((scrollY-trackTop)/trackSpan);
      schedule();
    }
    function measure() {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      stageWidth = surface.clientWidth;
      const width = Math.round(stageWidth * ratio);
      const height = Math.round(surface.clientHeight * ratio);
      const changed = width !== surface.width || height !== surface.height;
      if (changed) {
        surface.width = width;
        surface.height = height;
      }
      trackTop = track.getBoundingClientRect().top + scrollY;
      trackSpan = Math.max(1, track.offsetHeight - stage.clientHeight);
      if (changed) player.redraw();
      onScroll();
    }
    let lastCopy = -1;
    const articles = new Map(Array.from(stage.querySelectorAll('[data-cta-scene]'), node => [node.dataset.ctaScene, node]));
    function tick(now) {
      work = 0;
      const dt = Math.min(.05, (now - (lastTick || now - 16))/1000);
      lastTick = now;
      // V16 advances 19% of the remaining distance per 60 Hz tick.
      current = Math.abs(target-current) < .00015 ? target : current + (target-current)*(1-Math.exp(-dt*(stageWidth < 768 ? 19 : 12.64)));
      if (Math.abs(target-current) <= .00015) current = target;
      const wanted = walkFrame(current);
      player.request(wanted);
      // Keep chapter cues in the original timeline after the extended turn.
      const presented = displayed <= 305 ? displayed : displayed < 377
        ? 305 + Math.round((displayed - 305) * 62 / 72)
        : displayed < WALK_JOIN ? displayed - 10 : displayed - WALK_OFFSET;
      flag("frame", String(presented + 1));
      flag("requestedFrame", String(wanted + 1));
      if (current !== target) schedule(); else lastTick = 0;
      if (presented === lastCopy) return;
      lastCopy = presented;
      const points = [
        ['hero', 0], ['mid', 78], ['court', 145], ['arb', 413],
        ['prop', 545], ['bank', 685], ['corp', 811], ['fam', 1008],
        ['firm', 1136], ['mis', 1326],
      ];
      let activeIndex = points.length - 1;
      while (activeIndex > 0 && points[activeIndex][1] > presented) activeIndex--;
      for (let i = 0; i < points.length; i++) {
        const [name, from] = points[i];
        const to = points[i + 1]?.[1] ?? LAST + 24;
        const enter = i === 0 ? 1 : smooth(from - 12, from + 12, presented);
        const leave = i === points.length - 1 ? 1 : 1 - smooth(to - 12, to + 12, presented);
        let opacity = i === activeIndex ? 1 : 0;
        const progress = (presented - from) / (to - from);
        let copyShift = -smooth(0, 1, progress) * (stageWidth < 768 ? 6 : 16);
        // Allow the Firm copy to leave with the door, then reveal Mission as the rotunda comes into view.
        if (presented >= 1312 && presented <= 1341) {
          if (name === 'firm') {
            opacity = 1 - smooth(1312, 1325, presented);
            copyShift -= 12 * (1 - opacity);
          } else if (name === 'mis') {
            opacity = smooth(1327, 1341, presented);
          }
        }
        if (name === 'mis') copyShift = 10 * (1 - opacity);
        write('--' + name, enter.toFixed(3));
        write('--' + name + '-out', leave.toFixed(3));
        flag(name, opacity > .015 ? 'on' : 'off');
        const article = articles.get(name);
        if (article && (opacity || article.getAttribute('aria-hidden') !== 'true')) {
          article.style.setProperty('--copy-v', opacity.toFixed(3));
          article.style.setProperty('--copy-shift', copyShift.toFixed(2) + 'px');
          if (article.inert !== (opacity <= .58)) article.inert = opacity <= .58;
          const hidden = opacity <= .015 ? 'true' : 'false';
          if (article.getAttribute('aria-hidden') !== hidden) article.setAttribute('aria-hidden', hidden);
        }
      }
      write('--cta-frame', '1');
    }
    measure();
    current = target;
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(timeout);
      player.dispose();
      cancelAnimationFrame(work);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
    };
  }, [loadFilm, reduced, portrait]);

  const showGate = phase === 'gate' || phase === 'leaving';
  const landed = phase === 'film';

  return (
    <div className="cine">
      <link rel="stylesheet" href="/cinematic/cinematic.css" />
      {showGate && <Gate onAgree={agree} leaving={phase === 'leaving'} />}
      <main className={styles.page} inert={!ok}>
        {reduced ? (
          <>
            <section className={styles.still} aria-label="Lexora introduction">
              <Still index={0} />
              <header className={styles.header}>
                <a href={cinematicHome} aria-label="Lexora home"><img className={styles.headLogo} width="960" height="200" src="/media/logo.png" alt="Lexora Advocates & Consultants" /></a>
                <LandingNavigation active={cinematicHome} />
                <a className={styles.pill} href="/contact">Speak with us</a>
              </header>
              <div className={styles.stillCopy}><HeroCopy /></div>
            </section>
            <section className={styles.still} aria-label="Litigation">
              <Still index={COURT_STILL} />
              <div className={styles.stillCopy}><CourtCopy /></div>
            </section>
            <section className={styles.still} aria-label="Arbitration">
              <Still index={452} />
              <div className={styles.stillCopy}><ArbCopy /></div>
            </section>
            <section className={styles.still} aria-label="Property">
              <Still index={628} />
              <div className={styles.stillCopy}><PropCopy /></div>
            </section>
            <section className={styles.still} aria-label="Banking, finance and recovery">
              <Still index={748} />
              <div className={styles.stillCopy}><BankCopy /></div>
            </section>
            <section className={styles.still} aria-label="Corporate and MSME advisory">
              <Still index={868} />
              <div className={styles.stillCopy}><CorpCopy /></div>
            </section>
            <section className={styles.still} aria-label="Family law">
              <Still index={1026} />
              <div className={styles.stillCopy}><FamCopy /></div>
            </section>
            <section className={styles.still} aria-label="The firm">
              <Still index={1195} />
              <div className={styles.stillCopy}><FirmCopy /></div>
            </section>
            <section className={styles.still} aria-label="Mission and vision">
              <Still index={SOURCE_LAST} />
              <div className={styles.stillCopy}><MisCopy /></div>
            </section>
          </>
        ) : (
          <section ref={section} className={styles.timeline} aria-label="Lexora cinematic walkthrough">
            <div ref={screen} className={styles.screen} data-phase={phase} data-hero="on" data-court="off" data-mid="off" data-arb="off" data-prop="off" data-bank="off" data-corp="off" data-fam="off" data-firm="off" data-mis="off">
              <canvas ref={canvas} className={styles.film} aria-hidden="true" />
              <div className={styles.glow} aria-hidden="true" />
              <div className={styles.grain} aria-hidden="true" />
              <header className={styles.header} inert={phase !== "travel" && phase !== "film"}>
                <a href={cinematicHome} aria-label="Lexora home"><img ref={headLogo} className={styles.headLogo} data-landed={landed} width="960" height="200" src="/media/logo.png" alt="Lexora Advocates & Consultants" /></a>
                <LandingNavigation active={cinematicHome} />
                <a className={styles.pill} href="/contact">Speak with us</a>
              </header>
              <article className={styles.hero + ' ' + styles.motion} data-cta-scene="hero"><HeroCopy /></article>
              <article className={styles.mid + ' ' + styles.motion} data-cta-scene="mid"><MidCopy /></article>
              <article className={styles.court + ' ' + styles.motion} data-cta-scene="court"><CourtCopy /></article>
              <article className={styles.arb + ' ' + styles.motion} data-cta-scene="arb"><ArbCopy /></article>
              <article className={styles.prop + ' ' + styles.motion} data-cta-scene="prop"><PropCopy /></article>
              <article className={styles.bank + ' ' + styles.motion} data-cta-scene="bank"><BankCopy /></article>
              <article className={styles.corp + ' ' + styles.motion} data-cta-scene="corp"><CorpCopy /></article>
              <article className={styles.fam + ' ' + styles.motion} data-cta-scene="fam"><FamCopy /></article>
              <article className={styles.firm + ' ' + styles.motion} data-cta-scene="firm"><FirmCopy /></article>
              <article className={styles.mis + ' ' + styles.motion} data-cta-scene="mis"><MisCopy /></article>
              <div className={styles.loading} data-ready={ready && held} data-loaded={ready} data-landed={landed} aria-hidden="true">
                <i className={styles.veil} />
                <i className={styles.aura} />
                <span ref={loadLogo} className={styles.loadLogo}>
                  <img className={styles.logoBase} width="960" height="200" src="/media/logo.png" alt="" />
                  <img className={styles.logoShine} width="960" height="200" src="/media/logo.png" alt="" />
                </span>
                <i className={styles.bar} style={{ '--p': progress / 100 }} />
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
