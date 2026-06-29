'use strict';

/* ============================================================
   VOID303 — SCRIPT.JS
   00  Utilities
   01  Cursor (crosshair)
   02  Intro (minimal loading bar)
   03  Global grain overlay
   04a Hero model (white bg removal)
   04b Hero grain canvas (value-noise halftone + cursor)
   04c Hero coords (live coordinate readout)
   04d Logo glitch (proximity micro-glitch)
   05  Nav (scroll + offset hover)
   06  About (parallax + noise hover)
   07  Artists (expand on click)
   08  Merch (3D tilt)
   09  FAQ (accordion)
   10  Scroll Reveal
============================================================ */

const qs  = (s, c = document) => c.querySelector(s);
const qsa = (s, c = document) => [...c.querySelectorAll(s)];
const wait  = ms => new Promise(r => setTimeout(r, ms));
const lerp  = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const easeOut  = t => 1 - (1 - t) ** 3;
const easeInOut = t => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const smoothstep = t => t * t * (3 - 2 * t);

/* shared mouse position (avoids p5 pointer-events conflicts) */
const mouse = { x: -9999, y: -9999 };
document.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });


/* ============================================================
   01. CURSOR — CSS SVG data-URI cursor on body/a/button (style.css).
   OS-composited so it tracks the physical mouse with zero lag.
============================================================ */


/* ============================================================
   02. INTRO — minimal green loading bar
============================================================ */
(function initIntro() {
    const intro = qs('#intro');
    const fill  = qs('#intro-fill');
    const site  = qs('#site');
    if (!intro || !fill || !site) return;

    const DURATION = 2200;
    const start    = performance.now();

    function step(now) {
        const raw  = Math.min((now - start) / DURATION, 1);
        const ease = easeOut(raw);

        fill.style.width = `${ease * 100}%`;

        if (raw < 1) {
            requestAnimationFrame(step);
        } else {
            setTimeout(reveal, 380);
        }
    }

    requestAnimationFrame(step);

    function reveal() {
        intro.style.pointerEvents = 'none'; // unblock hover immediately
        intro.style.transition = 'opacity 0.7s ease';
        intro.style.opacity    = '0';
        site.removeAttribute('aria-hidden');
        document.body.classList.remove('no-scroll');
        setTimeout(() => { intro.classList.add('is-done'); }, 750);
    }
})();


/* ============================================================
   03. GLOBAL GRAIN OVERLAY — lightweight site-wide film grain
   Generates a 256×256 noise tile once (includes 4-6% green pixels),
   sets it as CSS background-image data URI on .noise-overlay.
   RAF loop shifts backgroundPosition ~1px/frame: zero canvas repaints.
============================================================ */
(function initGrainOverlay() {
    const overlay = qs('.noise-overlay');
    if (!overlay) return;

    const SIZE = 256;
    const off  = document.createElement('canvas');
    off.width  = off.height = SIZE;
    const octx = off.getContext('2d');
    const id   = octx.createImageData(SIZE, SIZE);
    const d    = id.data;

    /* Ink-cluster tile: 5-tap cross average creates organic blob patches */
    const raw = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) raw[i] = Math.random();

    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const i   = y * SIZE + x;
            const p4  = i * 4;
            const r   = raw[i];
            const avg = (r +
                raw[((y - 1) & 255) * SIZE + x] +
                raw[((y + 1) & 255) * SIZE + x] +
                raw[y * SIZE + ((x - 1) & 255)] +
                raw[y * SIZE + ((x + 1) & 255)]) * 0.2;

            if (r < 0.09) {
                d[p4] = 158; d[p4+1] = 255; d[p4+2] = 0; d[p4+3] = 255;
            } else if (avg < 0.43) {
                const g = (Math.random() * 22) | 0;
                d[p4] = d[p4+1] = d[p4+2] = g; d[p4+3] = 255;
            } else {
                const g = (215 + Math.random() * 40) | 0;
                d[p4] = d[p4+1] = d[p4+2] = g; d[p4+3] = 255;
            }
        }
    }
    octx.putImageData(id, 0, 0);
    overlay.style.backgroundImage = `url(${off.toDataURL()})`;

    /* Magnetic interference: dual-frequency sine waves + periodic glitch spike */
    let frame = 0, driftX = 0, driftY = 0;
    let glitchT = 5, gx = 0, gy = 0, glitchHold = 0;
    setInterval(() => {
        frame++;
        driftX += 0.45;
        driftY += 0.28;
        const wx = Math.sin(frame * 0.055) * 9 + Math.sin(frame * 0.021) * 4;
        const wy = Math.cos(frame * 0.038) * 6 + Math.cos(frame * 0.016) * 2.5;
        if (glitchHold > 0) {
            glitchHold--;
        } else {
            gx = 0; gy = 0;
            if (--glitchT <= 0) {
                glitchT = 3 + Math.floor(Math.random() * 8);
                if (Math.random() < 0.72) {
                    gx = (Math.random() - 0.5) * 74;
                    gy = (Math.random() - 0.5) * 37;
                    glitchHold = 2 + Math.floor(Math.random() * 3);
                }
            }
        }
        overlay.style.backgroundPosition = `${(driftX + wx + gx) | 0}px ${(driftY + wy + gy) | 0}px`;
    }, 42);
})();


/* ============================================================
   03b. HERO GRAIN SPOTLIGHT — generates a denser noise tile for the
   cursor-reactive grain thickening on the hero. CSS mask (set via
   --grain-x/--grain-y on the hero element) reveals it near the cursor.
============================================================ */
(function initHeroGrain() {
    const heroEl  = qs('#hero');
    const grainEl = qs('.hero__grain');
    const baseEl  = qs('.hero__grain-base');
    if (!heroEl || !grainEl) return;

    /* Generate one high-contrast bimodal tile shared by both layers */
    const SIZE = 256;
    const off  = document.createElement('canvas');
    off.width  = off.height = SIZE;
    const octx = off.getContext('2d');
    const id   = octx.createImageData(SIZE, SIZE);
    const d    = id.data;

    /* Same ink-cluster tile approach as global grain */
    const raw = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) raw[i] = Math.random();

    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const i   = y * SIZE + x;
            const p4  = i * 4;
            const r   = raw[i];
            const avg = (r +
                raw[((y - 1) & 255) * SIZE + x] +
                raw[((y + 1) & 255) * SIZE + x] +
                raw[y * SIZE + ((x - 1) & 255)] +
                raw[y * SIZE + ((x + 1) & 255)]) * 0.2;

            if (r < 0.11) {
                d[p4] = 158; d[p4+1] = 255; d[p4+2] = 0; d[p4+3] = 255;
            } else if (avg < 0.44) {
                const g = (Math.random() * 18) | 0;
                d[p4] = d[p4+1] = d[p4+2] = g; d[p4+3] = 255;
            } else {
                const g = (220 + Math.random() * 35) | 0;
                d[p4] = d[p4+1] = d[p4+2] = g; d[p4+3] = 255;
            }
        }
    }
    octx.putImageData(id, 0, 0);
    const tileURL = off.toDataURL();

    grainEl.style.backgroundImage = tileURL;
    if (baseEl) baseEl.style.backgroundImage = tileURL;

    /* Hero-specific magnetic waves — different frequencies; base layer moves counter-phase */
    let frame = 0, ox = 0, oy = 0, bx = 0, by = 0;
    let glitchT = 4, gx = 0, gy = 0, glitchHold = 0;
    setInterval(() => {
        frame++;
        ox += 0.6; oy += 0.4;
        bx += 0.35; by += 0.55;
        const wx = Math.sin(frame * 0.071) * 7 + Math.sin(frame * 0.029) * 3;
        const wy = Math.cos(frame * 0.047) * 5 + Math.cos(frame * 0.019) * 2;
        if (glitchHold > 0) {
            glitchHold--;
        } else {
            gx = 0; gy = 0;
            if (--glitchT <= 0) {
                glitchT = 3 + Math.floor(Math.random() * 7);
                if (Math.random() < 0.68) {
                    gx = (Math.random() - 0.5) * 58;
                    gy = (Math.random() - 0.5) * 30;
                    glitchHold = 2 + Math.floor(Math.random() * 3);
                }
            }
        }
        grainEl.style.backgroundPosition = `${(ox + wx + gx) | 0}px ${(oy + wy + gy) | 0}px`;
        if (baseEl) baseEl.style.backgroundPosition =
            `${(bx - wx * 0.7 + gx * 0.5) | 0}px ${(by - wy * 0.7 + gy * 0.5) | 0}px`;
    }, 42);

    heroEl.addEventListener('mousemove', e => {
        const rect = heroEl.getBoundingClientRect();
        heroEl.style.setProperty('--grain-x', `${e.clientX - rect.left}px`);
        heroEl.style.setProperty('--grain-y', `${e.clientY - rect.top}px`);
    }, { passive: true });

    heroEl.addEventListener('mouseleave', () => {
        heroEl.style.setProperty('--grain-x', '-999px');
        heroEl.style.setProperty('--grain-y', '-999px');
    });
})();


/* ============================================================
   03c. HERO MODEL INTERACTION — lazy parallax + proximity 3D tilt.
   Cursor anywhere in hero causes model to float slightly opposite
   direction (depth). Cursor near model adds a gentle rotateX/Y tilt.
============================================================ */
(function initHeroModelInteraction() {
    const heroEl  = qs('#hero');
    const modelEl = qs('.hero__model');
    if (!heroEl || !modelEl) return;

    /* Target values */
    let tpx = 0, tpy = 0;   /* parallax translate */
    let trx = 0, try_ = 0;  /* tilt rotateX / rotateY */
    let ts  = 1;             /* scale */

    /* Current lerped values */
    let cpx = 0, cpy = 0;
    let crx = 0, cry = 0;
    let cs  = 1;

    const RATE = 0.10;

    heroEl.addEventListener('mousemove', e => {
        const hr = heroEl.getBoundingClientRect();
        const mr = modelEl.getBoundingClientRect();

        /* Parallax: cursor normalised across full hero → max ±15px opposite */
        const hx = (e.clientX - hr.left) / hr.width  - 0.5;
        const hy = (e.clientY - hr.top)  / hr.height - 0.5;
        tpx = hx * -15;
        tpy = hy * -10;

        /* 3D tilt: only when cursor within ~100px of the model bounds */
        const near = e.clientX > mr.left - 100 && e.clientX < mr.right  + 100 &&
                     e.clientY > mr.top  - 80  && e.clientY < mr.bottom + 80;
        if (near) {
            const mx = (e.clientX - mr.left) / mr.width  - 0.5;
            const my = (e.clientY - mr.top)  / mr.height - 0.5;
            trx  = my * -5.5;
            try_ = mx *  5.5;
            ts   = 1.028;
        } else {
            trx = 0; try_ = 0; ts = 1;
        }
    }, { passive: true });

    heroEl.addEventListener('mouseleave', () => {
        tpx = 0; tpy = 0; trx = 0; try_ = 0; ts = 1;
    });

    (function loop() {
        requestAnimationFrame(loop);
        cpx = lerp(cpx, tpx, RATE);
        cpy = lerp(cpy, tpy, RATE);
        crx = lerp(crx, trx, RATE);
        cry = lerp(cry, try_, RATE);
        cs  = lerp(cs,  ts,  RATE);

        modelEl.style.transform =
            `translate(${cpx.toFixed(2)}px, ${cpy.toFixed(2)}px) ` +
            `perspective(1000px) rotateX(${crx.toFixed(3)}deg) rotateY(${cry.toFixed(3)}deg) ` +
            `scale(${cs.toFixed(4)})`;
    })();
})();


/* ============================================================
   04a. HERO MODEL — displayed as-is, no background removal.
============================================================ */
(function initHeroModel() {
    /* image shown without effects */
})();


/* ============================================================
   04b. HERO PARTICLES — soft atmospheric dust replacing grain canvas.
   2400 (desktop) / 800 (mobile) circular particles, each drifting
   sinusoidally from a fixed base position. ctx.filter blur(0.8px)
   gives soft hazy edges. ~1.2% particles carry a faint acid-green tint.
   Cursor repulsion within 200px. Mobile detected via (hover:none) —
   reduced count and no cursor interaction for performance.
============================================================ */
(function initHeroParticles() {
    const heroEl = qs('#hero');
    const canvas = qs('#hero-bg-canvas');
    if (!heroEl || !canvas) return;

    const ctx      = canvas.getContext('2d');
    const isMobile = window.matchMedia('(hover: none)').matches;
    const COUNT    = isMobile ? 5000 : 18000;
    const CURSOR_R = 100;
    const CR2      = CURSOR_R * CURSOR_R;

    let w = 0, h = 0;
    let mx = -9999, my = -9999;
    let cs = 0, cursorIn = false;

    let heroRect = heroEl.getBoundingClientRect();
    window.addEventListener('resize', () => { heroRect = heroEl.getBoundingClientRect(); }, { passive: true });

    if (!isMobile) {
        heroEl.addEventListener('mousemove', e => {
            mx = e.clientX - heroRect.left;
            my = e.clientY - heroRect.top;
            cursorIn = true;
            cs = 1;
        }, { passive: true });
        heroEl.addEventListener('mouseleave', () => { cursorIn = false; });
    }

    // Packed typed arrays for cache efficiency
    const baseX  = new Float32Array(COUNT);
    const baseY  = new Float32Array(COUNT);
    const phase  = new Float32Array(COUNT);
    const freqX  = new Float32Array(COUNT);
    const freqY  = new Float32Array(COUNT);
    const ampX   = new Float32Array(COUNT);
    const ampY   = new Float32Array(COUNT);
    const radius = new Float32Array(COUNT);
    const alpha  = new Float32Array(COUNT);
    const isGrn  = new Uint8Array(COUNT);
    const pxArr  = new Float32Array(COUNT);
    const pyArr  = new Float32Array(COUNT);
    const excite = new Float32Array(COUNT); /* 0-1 attraction excitement per particle */

    function seedParticles() {
        for (let i = 0; i < COUNT; i++) {
            baseX[i]  = Math.random() * w;
            baseY[i]  = Math.random() * h;
            phase[i]  = Math.random() * Math.PI * 2;
            freqX[i]  = 0.0003 + Math.random() * 0.0008;
            freqY[i]  = 0.0002 + Math.random() * 0.0006;
            ampX[i]   = 25 + Math.random() * 70;
            ampY[i]   = 18 + Math.random() * 50;
            radius[i] = 0.5 + Math.random() * 1.1;
            alpha[i]  = 0.15 + Math.random() * 0.28;
            isGrn[i]  = Math.random() < 0.012 ? 1 : 0;
        }
    }

    function resize() {
        w = heroEl.offsetWidth  || 1440;
        h = heroEl.offsetHeight || 900;
        canvas.width  = w;
        canvas.height = h;
        seedParticles();
    }

    let t = 0;
    function draw() {
        requestAnimationFrame(draw);
        t++;

        cs = lerp(cs, cursorIn ? 1 : 0, 0.15);
        const useCursor = !isMobile && cs > 0.005;

        // Full update every frame when cursor active; every 2nd frame otherwise
        if (useCursor || (t & 1) === 0) {
            for (let i = 0; i < COUNT; i++) {
                let px = baseX[i] + Math.sin(phase[i] + t * freqX[i]) * ampX[i];
                let py = baseY[i] + Math.cos(phase[i] + t * freqY[i]) * ampY[i];

                if (useCursor) {
                    const dx = px - mx, dy = py - my;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < CR2 && d2 > 0.001) {
                        const d   = Math.sqrt(d2);
                        const tn  = 1 - d / CURSOR_R;
                        const falloff = tn * tn * (3 - 2 * tn);
                        /* Rhythmic bass pulse: two incommensurable frequencies,
                           never drops to zero so attraction is always alive */
                        const raw     = Math.sin(t * 0.087);
                        const pulse   = 0.18 + 1.2 * Math.max(0, raw * raw * raw);
                        const attract = cs * falloff * pulse;
                        /* Pull toward cursor along unit vector */
                        px -= (dx / d) * attract * 34;
                        py -= (dy / d) * attract * 34;
                        excite[i] = lerp(excite[i], attract, 0.12);
                    } else {
                        excite[i] = lerp(excite[i], 0, 0.043);
                    }
                } else {
                    excite[i] = lerp(excite[i], 0, 0.043);
                }

                pxArr[i] = px;
                pyArr[i] = py;
            }
        }

        ctx.clearRect(0, 0, w, h);

        // rect() is ~4× faster than arc() for tiny particles; visually identical at sub-2px
        ctx.fillStyle = 'rgba(200,200,200,0.22)';
        ctx.beginPath();
        for (let i = 0; i < COUNT; i++) {
            if (isGrn[i]) continue;
            const r = radius[i] * (1 + excite[i] * 0.7);
            ctx.rect(pxArr[i] - r, pyArr[i] - r, r + r, r + r);
        }
        ctx.fill();

        ctx.fillStyle = 'rgba(158,255,0,0.13)';
        ctx.beginPath();
        for (let i = 0; i < COUNT; i++) {
            if (!isGrn[i]) continue;
            const r = radius[i] * (1 + excite[i] * 0.7);
            ctx.rect(pxArr[i] - r, pyArr[i] - r, r + r, r + r);
        }
        ctx.fill();
    }

    resize();
    window.addEventListener('resize', resize);
    draw();
})();


/* ============================================================
   04c. HERO LOGO — CSS drop-shadow chain on .hero__logo handles the
   3D extrusion. No JS pixel processing needed: LOGO_cropped.png has
   a transparent background with white/distressed letterforms that
   sit cleanly on the dark hero. initLogoGlitch resets logo.style.filter
   to '' which falls back cleanly to the CSS drop-shadow chain.
============================================================ */




/* ============================================================
   05. NAV — scroll state + mobile menu + character scramble hover
============================================================ */
(function initNav() {
    const nav    = qs('#nav');
    const burger = qs('.nav__burger');
    const links  = qs('.nav__links');
    if (!nav) return;

    /* Scroll: switch from mix-blend-mode to solid background */
    const onScroll = () => {
        nav.classList.toggle('is-scrolled', window.scrollY > 60);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    /* Mobile menu */
    if (burger && links) {
        burger.addEventListener('click', () => {
            const open = burger.getAttribute('aria-expanded') === 'true';
            burger.setAttribute('aria-expanded', String(!open));
            links.classList.toggle('is-open', !open);
        });
    }

    /* Character scramble hover on nav links */
    const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%*!?|\\^~';
    const FRAME_MS = 32;
    const FRAMES_PER_CHAR = 4;

    qsa('.nav__link').forEach(link => {
        const span = link.querySelector('span');
        if (!span) return;

        const original = span.getAttribute('data-text') || span.textContent.trim();
        const len = original.length;
        let timer = null;
        let frame = 0;

        function tick() {
            frame++;
            const settled = Math.min(Math.floor(frame / FRAMES_PER_CHAR), len);
            let out = '';
            for (let i = 0; i < len; i++) {
                if (i < settled || original[i] === ' ') {
                    out += original[i];
                } else {
                    out += CHARS[Math.floor(Math.random() * CHARS.length)];
                }
            }
            span.textContent = out;
            if (settled < len) {
                timer = setTimeout(tick, FRAME_MS);
            } else {
                span.textContent = original;
            }
        }

        link.addEventListener('mouseenter', () => {
            clearTimeout(timer);
            frame = 0;
            span.style.color = 'var(--accent)';
            tick();
        });

        link.addEventListener('mouseleave', () => {
            clearTimeout(timer);
            span.textContent = original;
            span.style.color = '';
        });
    });
})();


/* ============================================================
   06. ABOUT — parallax on scroll + noise hover on heading words
============================================================ */
(function initAbout() {
    const heading = qs('.parallax-text');
    if (!heading) return;

    /* Scroll parallax on the heading */
    const words = qsa('.about__word', heading);

    function onScroll() {
        const rect = heading.getBoundingClientRect();
        const progress = -rect.top / window.innerHeight;
        words.forEach((word, i) => {
            const offset = progress * (i + 1) * 28;
            word.style.transform = `translateY(${offset}px)`;
        });
    }

    window.addEventListener('scroll', onScroll, { passive: true });

    /* Noise distortion on hover */
    /* We achieve subtle distortion by briefly applying a CSS blur + slight skew */
    qsa('.noise-hover').forEach(word => {
        word.addEventListener('mouseenter', () => {
            word.style.transition = 'filter 0.05s ease, transform 0.05s ease';
            word.style.filter  = 'blur(1.5px)';
            word.style.transform = 'skewX(-1.5deg)';
            setTimeout(() => {
                word.style.filter   = '';
                word.style.transform = '';
                word.style.transition = 'filter 0.3s ease, transform 0.3s ease';
            }, 110);
        });
    });
})();


/* ============================================================
   06b. ABOUT STATS — fast count-up on scroll into view
============================================================ */
(function initAboutStats() {
    const nums = qsa('.stat__num[data-count]');
    if (!nums.length) return;

    const DURATION = 650;

    function animateCount(el) {
        const target = parseInt(el.dataset.count, 10);
        const pad    = el.dataset.count.length;
        const start  = performance.now();
        function tick(now) {
            const t    = Math.min((now - start) / DURATION, 1);
            const ease = t * (2 - t);
            el.textContent = String(Math.round(ease * target)).padStart(pad, '0');
            if (t < 1) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
    }

    const statsEl = qs('.about__stats');
    if (!statsEl) return;

    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            nums.forEach(animateCount);
            observer.disconnect();
        });
    }, { threshold: 0.6 });

    observer.observe(statsEl);
})();


/* ============================================================
   06c. 303 IMAGE — 3D tilt follows cursor on hover
============================================================ */
(function init303Tilt() {
    const el = qs('.about__moon');
    if (!el) return;

    const RATE = 0.22;
    let trx = 0, try_ = 0, ts = 1;
    let crx = 0, cry = 0, cs  = 1;

    el.addEventListener('mousemove', e => {
        const r  = el.getBoundingClientRect();
        const mx = (e.clientX - r.left)  / r.width  - 0.5;
        const my = (e.clientY - r.top)   / r.height - 0.5;
        trx  = my * -28;
        try_ = mx *  28;
        ts   = 1.10;
    });

    el.addEventListener('mouseleave', () => { trx = 0; try_ = 0; ts = 1; });

    (function tick() {
        crx += (trx - crx) * RATE;
        cry += (try_ - cry) * RATE;
        cs  += (ts  - cs)  * RATE;
        el.style.transform =
            `perspective(600px) rotateX(${crx}deg) rotateY(${cry}deg) scale(${cs})`;
        requestAnimationFrame(tick);
    })();
})();


/* ============================================================
   07. LINEUP — expanding columns
   Inspired by lineup.html: lerp(colW[i], targetW[i], 0.09),
   40% expand ratio, equal shrink on rest. Pure HTML/CSS/JS,
   no canvas. Mobile (<640px) handled by CSS + click toggle.
============================================================ */
(function initLineup() {
    const container = qs('#lineup');
    if (!container) return;

    const cols = qsa('.lineup__col', container);
    const N = cols.length;
    if (!N) return;

    const colW    = new Array(N).fill(0);
    const targetW = new Array(N).fill(0);
    let baseW    = 0;
    let totalW   = 0;
    let hoverCol = -1;

    const isMobile = () => window.innerWidth <= 640;

    /* ── Seed equal widths on init / resize ── */
    function init() {
        totalW = container.offsetWidth;
        baseW  = totalW / N;
        for (let i = 0; i < N; i++) {
            colW[i]    = baseW;
            targetW[i] = baseW;
            cols[i].style.width = baseW + 'px';
        }
    }

    /* ── Desktop: hover expands column ── */
    cols.forEach((col, i) => {
        col.addEventListener('mouseenter', () => { if (!isMobile()) hoverCol = i; });
        col.addEventListener('mouseleave', () => { if (!isMobile()) hoverCol = -1; });
    });
    container.addEventListener('mouseleave', () => { hoverCol = -1; });

    /* ── Mobile: click toggles is-expanded, CSS handles height ── */
    cols.forEach((col, i) => {
        col.addEventListener('click', () => {
            if (!isMobile()) return;
            const was = col.classList.contains('is-expanded');
            cols.forEach(c => c.classList.remove('is-expanded'));
            if (!was) col.classList.add('is-expanded');
        });
        col.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') col.click();
        });
    });

    /* ── RAF loop: lerp widths + fade label/content ── */
    function tick() {
        requestAnimationFrame(tick);

        if (isMobile()) {
            /* Clear any JS-set widths so CSS takes full control */
            cols.forEach(col => col.style.removeProperty('width'));
            return;
        }

        totalW = container.offsetWidth;
        baseW  = totalW / N;
        const expandedW = totalW * 0.40;
        const othersW   = (totalW - expandedW) / (N - 1);
        const rangeW    = expandedW - baseW;

        /* Set targets — same logic as lineup.html updateTargets() */
        for (let i = 0; i < N; i++) {
            targetW[i] = (hoverCol !== -1)
                ? (i === hoverCol ? expandedW : othersW)
                : baseW;
        }

        /* Animate — lerp(colW[i], targetW[i], 0.09) from lineup.html */
        for (let i = 0; i < N; i++) {
            colW[i] += (targetW[i] - colW[i]) * 0.09;
        }

        /* Apply widths + drive opacity via openness */
        for (let i = 0; i < N; i++) {
            const w = colW[i];
            cols[i].style.width = w + 'px';

            const openness = rangeW > 1
                ? Math.max(0, Math.min(1, (w - baseW) / rangeW))
                : 0;

            const labelEl   = cols[i].querySelector('.lineup__label-wrap');
            const contentEl = cols[i].querySelector('.lineup__content');

            if (labelEl)   labelEl.style.opacity   = Math.max(0, 1 - openness * 4);
            if (contentEl) contentEl.style.opacity = Math.max(0, openness * 1.7 - 0.5);

            cols[i].classList.toggle('is-hovered', i === hoverCol);
        }
    }

    init();
    window.addEventListener('resize', init, { passive: true });
    requestAnimationFrame(tick);
})();


/* ============================================================
   08. SCHEDULE — propagate tier classes + hover handled by CSS
   Reads data-tier from each <li> and adds .tier-N to .schedule__artist
   so CSS font-size rules (by class, not attribute child selector) work.
============================================================ */
(function initSchedule() {
    qsa('.schedule__item').forEach(item => {
        const tier   = item.dataset.tier;
        const artist = item.querySelector('.schedule__artist');
        if (artist && tier) artist.classList.add('tier-' + tier);
    });
})();


/* ============================================================
   09. MERCH — CSS 3D tilt on hover
============================================================ */
(function initMerch() {
    const cards = qsa('.merch-card');
    if (!cards.length) return;

    cards.forEach(card => {
        const inner = qs('.merch-card__inner', card);
        if (!inner) return;

        card.addEventListener('mousemove', e => {
            const r   = inner.getBoundingClientRect();
            const cx  = r.left + r.width  / 2;
            const cy  = r.top  + r.height / 2;
            const dx  = (e.clientX - cx) / (r.width  / 2);
            const dy  = (e.clientY - cy) / (r.height / 2);
            const rx  = dy * -7;   /* tilt X */
            const ry  = dx *  7;   /* tilt Y */
            inner.style.transform = `perspective(800px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(8px)`;
        });

        card.addEventListener('mouseleave', () => {
            inner.style.transition = 'transform 0.6s var(--ease-expo)';
            inner.style.transform  = '';
            setTimeout(() => { inner.style.transition = ''; }, 650);
        });
    });
})();


/* ============================================================
   10. FAQ — accordion
============================================================ */
(function initFaq() {
    const items = qsa('.faq-item');
    if (!items.length) return;

    items.forEach(item => {
        const btn = qs('.faq-item__q', item);
        if (!btn) return;

        btn.addEventListener('click', () => {
            const isOpen = item.classList.contains('is-open');

            /* close all */
            items.forEach(i => {
                i.classList.remove('is-open');
                qs('.faq-item__q', i)?.setAttribute('aria-expanded', 'false');
            });

            if (!isOpen) {
                item.classList.add('is-open');
                btn.setAttribute('aria-expanded', 'true');
            }
        });
    });
})();


/* ============================================================
   10b. FOOTER NAV — same character scramble as the main nav
============================================================ */
(function initFooterNav() {
    const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%*!?|\\^~';
    const FRAME_MS = 32;
    const FRAMES_PER_CHAR = 4;

    qsa('.footer__nav a').forEach(link => {
        const original = link.textContent.trim();
        const span = document.createElement('span');
        span.textContent = original;
        link.textContent = '';
        link.appendChild(span);

        let timer = null;
        let frame = 0;
        const len = original.length;

        function tick() {
            frame++;
            const settled = Math.min(Math.floor(frame / FRAMES_PER_CHAR), len);
            let out = '';
            for (let i = 0; i < len; i++) {
                out += (i < settled || original[i] === ' ')
                    ? original[i]
                    : CHARS[Math.floor(Math.random() * CHARS.length)];
            }
            span.textContent = out;
            if (settled < len) timer = setTimeout(tick, FRAME_MS);
            else span.textContent = original;
        }

        link.addEventListener('mouseenter', () => {
            clearTimeout(timer);
            frame = 0;
            span.style.color = 'var(--accent)';
            tick();
        });
        link.addEventListener('mouseleave', () => {
            clearTimeout(timer);
            span.textContent = original;
            span.style.color = '';
        });
    });
})();


/* ============================================================
   10. ATM BREAK — cursor parallax on model + moon
   Model follows cursor; moon drifts in the opposite direction.
   Same lerp rate as the hero model (0.08) for a consistent feel.
============================================================ */
(function initAtmBreak() {
    const breaks = qsa('.atm-break');
    if (!breaks.length) return;

    const state = breaks.map(wrap => ({
        wrap,
        imgs: qsa('img', wrap),
        tx: 0, ty: 0,
        cx: 0, cy: 0,
    }));

    state.forEach(s => {
        s.wrap.addEventListener('mousemove', e => {
            const r = s.wrap.getBoundingClientRect();
            s.tx = ((e.clientX - r.left) / r.width  - 0.5) * 20;
            s.ty = ((e.clientY - r.top)  / r.height - 0.5) * 10;
        }, { passive: true });
        s.wrap.addEventListener('mouseleave', () => { s.tx = 0; s.ty = 0; });
    });

    (function tick() {
        requestAnimationFrame(tick);
        state.forEach(s => {
            s.cx = lerp(s.cx, s.tx, 0.08);
            s.cy = lerp(s.cy, s.ty, 0.08);
            s.imgs.forEach((img, i) => {
                const dx = (i === 0 ? 1 : -1.5) * s.cx;
                const dy = (i === 0 ? 1 : -0.9) * s.cy;
                img.style.transform = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px)`;
            });
        });
    })();
})();


/* ============================================================
   11. SCROLL REVEAL — IntersectionObserver
============================================================ */
(function initReveal() {
    const els = qsa('.reveal');
    if (!els.length) return;

    const obs = new IntersectionObserver(entries => {
        entries.forEach(e => {
            if (e.isIntersecting) {
                e.target.classList.add('is-visible');
                obs.unobserve(e.target);
            }
        });
    }, { threshold: 0.10, rootMargin: '0px 0px -40px 0px' });

    els.forEach(el => obs.observe(el));
})();
