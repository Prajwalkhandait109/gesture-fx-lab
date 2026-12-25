(() => {
    'use strict';

    // ─── Landmarks ───────────────────────────────────────────────────────────
    const FINGERTIPS = [4, 8, 12, 16, 20];   // thumb → pinky

    const CONNECTIONS = [
      [0,1],[1,2],[2,3],[3,4],
      [0,5],[5,6],[6,7],[7,8],
      [5,9],[9,10],[10,11],[11,12],
      [9,13],[13,14],[14,15],[15,16],
      [13,17],[17,18],[18,19],[19,20],
      [0,17]
    ];

    // Cat's cradle weave: [leftTipIdx, rightTipIdx] into FINGERTIPS array
    const CRADLE_LINKS = [
      // Matching finger–finger
      [0,0],[1,1],[2,2],[3,3],[4,4],
      // Adjacent cross-weave
      [0,1],[1,0],
      [1,2],[2,1],
      [2,3],[3,2],
      [3,4],[4,3],
      // Long diagonal strands
      [0,2],[2,0],
      [1,3],[3,1],
      [2,4],[4,2],
    ];

    // ─── State ───────────────────────────────────────────────────────────────
    let handResults     = null;
    let particles       = [];
    let touchCooldown   = {};
    let fpsCounter      = 0;
    let lastFpsStamp    = Date.now();

    const statusEl = document.getElementById('status');
    const fpsEl    = document.getElementById('fps');
    const videoEl  = document.getElementById('webcam');

    // Precomputed constants
    const TWO_PI        = Math.PI * 2;
    const FINGERTIP_SET = new Set(FINGERTIPS);
    // Particle color palette
    const PALETTE = ['#00ffff','#ff00ff','#ffff00','#00ff88','#ff88ff','#ffffff','#88ffff'];

    // ─── MediaPipe Hands ─────────────────────────────────────────────────────
    const mpHands = new Hands({
      locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`
    });
    mpHands.setOptions({
      maxNumHands: 2,
      modelComplexity: 0,
      minDetectionConfidence: 0.68,
      minTrackingConfidence: 0.50
    });
    mpHands.onResults(r => { handResults = r; });

    // ─── p5.js Sketch ────────────────────────────────────────────────────────
    new p5(p => {

      // Normalize landmark to mirrored canvas coords
      const lm2c = lm => ({
        x: p.width  - lm.x * p.width,
        y: lm.y * p.height
      });

      // ── Setup ─────────────────────────────────────────────────────────────
      p.setup = () => {
        p.createCanvas(p.windowWidth, p.windowHeight);
        p.frameRate(60);

        // Start MediaPipe camera (handles getUserMedia internally)
        const cam = new Camera(videoEl, {
          onFrame: async () => { await mpHands.send({ image: videoEl }); },
          width: 640, height: 480
        });

        cam.start()
          .then(() => {
            statusEl.textContent = '◈ SHOW YOUR HANDS ◈';
            setTimeout(() => { statusEl.style.opacity = '0'; }, 3200);
          })
          .catch(err => {
            statusEl.textContent = '⚠ CAMERA ERROR — ' + (err.message || err);
          });
      };

      p.windowResized = () => p.resizeCanvas(p.windowWidth, p.windowHeight);

      // ── Main Draw Loop ────────────────────────────────────────────────────
      p.draw = () => {
        // Deep midnight-blue background with subtle motion trail
        const ctx = p.drawingContext;
        ctx.fillStyle = 'rgba(2, 3, 18, 0.86)';
        ctx.fillRect(0, 0, p.width, p.height);

        renderVideoSilhouette(ctx);

        if (handResults?.multiHandLandmarks?.length) {
          let lHand = null, rHand = null;

          for (let i = 0; i < handResults.multiHandLandmarks.length; i++) {
            const label = handResults.multiHandedness[i].label;
            // After video mirror: camera "Left" appears on screen's Right
            if (label === 'Left') rHand = handResults.multiHandLandmarks[i];
            else                  lHand = handResults.multiHandLandmarks[i];
          }

          if (lHand) renderHandSkeleton(ctx, lHand, '#00ffee', '#0055ff');
          if (rHand) renderHandSkeleton(ctx, rHand, '#ff00cc', '#ff4400');

          if (lHand && rHand) {
            renderCradleStrings(ctx, lHand, rHand);
            checkTouchExplosions(lHand, rHand);
          }
        }

        renderParticles(ctx);
        updateFPS();
      };

      // ── Dark video silhouette ─────────────────────────────────────────────
      const renderVideoSilhouette = (ctx) => {
        if (!videoEl || videoEl.readyState < 2) return;
        const vw = videoEl.videoWidth  || 1280;
        const vh = videoEl.videoHeight || 720;
        const sc = Math.max(p.width / vw, p.height / vh);
        const dw = vw * sc, dh = vh * sc;
        const dx = (p.width  - dw) / 2;
        const dy = (p.height - dh) / 2;

        ctx.save();
        ctx.globalAlpha = 0.10;
        ctx.imageSmoothingEnabled = false;
        // Mirror horizontally
        ctx.translate(p.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(videoEl, dx, dy, dw, dh);
        ctx.restore();
      };

      // ── Hand skeleton + glowing joints ───────────────────────────────────
      const renderHandSkeleton = (ctx, landmarks, primaryCol, accentCol) => {
        const pts = landmarks.map(lm => lm2c(lm));

        // All connections → one path, one stroke call
        ctx.save();
        ctx.lineCap     = 'round';
        ctx.shadowBlur  = 6;
        ctx.shadowColor = primaryCol;
        ctx.strokeStyle = primaryCol + '55';
        ctx.lineWidth   = 1.5;
        ctx.beginPath();
        for (const [a, b] of CONNECTIONS) {
          ctx.moveTo(pts[a].x, pts[a].y);
          ctx.lineTo(pts[b].x, pts[b].y);
        }
        ctx.stroke();
        ctx.restore();

        // Non-tip joints — one batched fill
        ctx.save();
        ctx.shadowBlur  = 12;
        ctx.shadowColor = primaryCol;
        ctx.fillStyle   = primaryCol;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          if (!FINGERTIP_SET.has(i)) {
            ctx.moveTo(pts[i].x + 3.8, pts[i].y);
            ctx.arc(pts[i].x, pts[i].y, 3.8, 0, TWO_PI);
          }
        }
        ctx.fill();
        ctx.restore();

        // Fingertip outer glow — one batched fill
        ctx.save();
        ctx.shadowBlur  = 26;
        ctx.shadowColor = primaryCol;
        ctx.fillStyle   = accentCol;
        ctx.beginPath();
        for (const i of FINGERTIPS) {
          ctx.moveTo(pts[i].x + 8, pts[i].y);
          ctx.arc(pts[i].x, pts[i].y, 8, 0, TWO_PI);
        }
        ctx.fill();
        // White cores — one batched fill (reuse same save/restore)
        ctx.shadowBlur  = 8;
        ctx.shadowColor = '#ffffff';
        ctx.fillStyle   = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        for (const i of FINGERTIPS) {
          ctx.moveTo(pts[i].x + 3.5, pts[i].y);
          ctx.arc(pts[i].x, pts[i].y, 3.5, 0, TWO_PI);
        }
        ctx.fill();
        ctx.restore();
      };

      // ── Cat's Cradle strings ──────────────────────────────────────────────
      const renderCradleStrings = (ctx, lLms, rLms) => {
        const lTips = FINGERTIPS.map(i => lm2c(lLms[i]));
        const rTips = FINGERTIPS.map(i => lm2c(rLms[i]));
        const maxD  = p.width * 0.85;

        // Pre-compute all link params once (avoids redundant math across draw passes)
        const links = CRADLE_LINKS.map(([li, ri]) => {
          const lp = lTips[li], rp = rTips[ri];
          const t  = Math.min(Math.hypot(lp.x - rp.x, lp.y - rp.y) / maxD, 1);
          let r, g, b;
          if (t < 0.5) {
            const s = t * 2; r = (s * 255) | 0; g = ((1 - s) * 255) | 0; b = 255;
          } else {
            const s = (t - 0.5) * 2; r = 255; g = (s * 255) | 0; b = ((1 - s) * 255) | 0;
          }
          return { lp, rp,
                   col:    `rgb(${r},${g},${b})`,
                   weight: 1.2 + (1 - t) * 2.3,
                   glow:   6   + (1 - t) * 18,
                   alpha:  0.4 + (1 - t) * 0.6 };
        });

        ctx.save();
        ctx.lineCap = 'round';

        // ── Pass 1: soft outer halo ──────────────────────────────────────
        for (const lk of links) {
          ctx.globalAlpha = lk.alpha * 0.28;
          ctx.shadowBlur  = lk.glow * 1.5;
          ctx.shadowColor = lk.col;
          ctx.strokeStyle = lk.col;
          ctx.lineWidth   = lk.weight * 2.5;
          ctx.beginPath(); ctx.moveTo(lk.lp.x, lk.lp.y); ctx.lineTo(lk.rp.x, lk.rp.y); ctx.stroke();
        }

        // ── Pass 2: laser core ───────────────────────────────────────────
        for (const lk of links) {
          ctx.globalAlpha = lk.alpha;
          ctx.shadowBlur  = lk.glow;
          ctx.shadowColor = lk.col;
          ctx.strokeStyle = lk.col;
          ctx.lineWidth   = lk.weight;
          ctx.beginPath(); ctx.moveTo(lk.lp.x, lk.lp.y); ctx.lineTo(lk.rp.x, lk.rp.y); ctx.stroke();
        }

        ctx.restore();
      };

      // ── Touch detection → particle explosion ──────────────────────────────
      const checkTouchExplosions = (lLms, rLms) => {
        const lTips = FINGERTIPS.map((idx, k) => ({ pt: lm2c(lLms[idx]), id: `L${k}` }));
        const rTips = FINGERTIPS.map((idx, k) => ({ pt: lm2c(rLms[idx]), id: `R${k}` }));

        for (const lt of lTips) {
          for (const rt of rTips) {
            const key = lt.id + rt.id;
            const d   = Math.hypot(lt.pt.x - rt.pt.x, lt.pt.y - rt.pt.y);

            if (d < 40 && !touchCooldown[key]) {
              touchCooldown[key] = true;
              spawnExplosion((lt.pt.x + rt.pt.x) / 2, (lt.pt.y + rt.pt.y) / 2);
            } else if (d > 58) {
              touchCooldown[key] = false;
            }
          }
        }
      };

      const spawnExplosion = (x, y) => {
        if (particles.length > 380) return;
        const n = 18 + Math.floor(Math.random() * 10);
        for (let i = 0; i < n; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 3 + Math.random() * 11;
          particles.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1.0,
            decay: 0.011 + Math.random() * 0.028,
            radius: 4 + Math.random() * 7,
            col: PALETTE[Math.floor(Math.random() * PALETTE.length)]
          });
        }
      };

      // ── Particle system ───────────────────────────────────────────────────
      const renderParticles = (ctx) => {
        if (!particles.length) return;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter'; // additive blending = free glow, no shadowBlur
        ctx.shadowBlur = 0;
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x  += pt.vx;
          pt.y  += pt.vy;
          pt.vy += 0.19;
          pt.vx *= 0.97;
          pt.vy *= 0.98;
          pt.life -= pt.decay;

          if (pt.life <= 0) { particles.splice(i, 1); continue; }

          ctx.globalAlpha = pt.life * 0.85;
          ctx.fillStyle   = pt.col;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.radius * pt.life, 0, TWO_PI);
          ctx.fill();
        }
        ctx.restore();
      };

      // ── FPS display ───────────────────────────────────────────────────────
      const updateFPS = () => {
        fpsCounter++;
        const now = Date.now();
        if (now - lastFpsStamp >= 1000) {
          fpsEl.textContent = `◈ ${fpsCounter} FPS ◈`;
          fpsCounter = 0;
          lastFpsStamp = now;
        }
      };

    }); // end p5 sketch

  })();
