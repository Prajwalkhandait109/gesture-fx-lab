/* =============================================
   gestures.js — MediaPipe Hands Integration
   Extended gesture vocabulary:
     • open / fist / pinch / neutral  (single-hand pose)
     • point  — only index finger      → particle burst
     • peace  — index + middle         → gravity well (attractor)
     • thumbs_up — only thumb          → reset orientation
     • rock   — index + pinky          → shockwave (implode → burst)
     • swipe_left / swipe_right        → previous / next template
     • two_hands                       → zoom by hand spread
     • hand position (x,y,z)           → tilt + attractor target
   ============================================= */

export class GestureController {
    constructor() {
        this.hands = null;
        this.camera = null;
        this.videoElement = null;
        this.gestureCanvas = null;
        this.gestureCtx = null;
        this.isReady = false;
        this.lastResults = null;

        // Smoothed wrist trajectory for swipe detection
        this._wristHistory = [];

        // Gesture state exposed to consumers
        this.state = {
            handCount: 0,

            // Pose / shape
            spread: 0,                 // 0–1 openness
            isFist: false,
            isPinch: false,
            isPoint: false,
            isPeace: false,
            isThumbsUp: false,
            isRock: false,
            fingersExtended: [false, false, false, false, false], // thumb..pinky

            // Position
            wristX: 0.5,               // normalized, mirrored to feel natural
            wristY: 0.5,
            wristZ: 0,                 // relative depth (negative = closer)
            prevWristX: 0.5,

            // Orientation
            wristAngle: 0,
            handTilt: 0,               // -1..1

            // Multi-hand
            twoHandDistance: 0,
            twoHandsActive: false,

            // One-shot events (true for one frame)
            swipeDirection: null,      // 'left' | 'right' | null
            burstTrigger: false,
            shockwaveTrigger: false,
            resetTrigger: false,
            paletteTrigger: false,
            templateTrigger: null,     // 'next' | 'prev'

            gestureLabel: 'none',
        };

        // Cooldowns (frames)
        this._swipeCooldown = 0;
        this._pinchCooldown = 0;
        this._burstCooldown = 0;
        this._resetCooldown = 0;
        this._shockwaveCooldown = 0;

        // External event hooks
        this.onColorChange = null;
        this.onTemplateNext = null;
        this.onTemplatePrev = null;
        this.onBurst = null;       // (origin, strength)
        this.onShockwave = null;   // (origin)
        this.onReset = null;       // ()
    }

    async init(videoElement, gestureCanvas) {
        this.videoElement = videoElement;
        this.gestureCanvas = gestureCanvas;
        this.gestureCtx = gestureCanvas.getContext('2d');

        // Load MediaPipe Hands via CDN
        const { Hands } = await this._loadMediaPipe();
        const { Camera } = await this._loadCamera();

        this.hands = new Hands({
            locateFile: (file) =>
                `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
        });

        this.hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.6,
            minTrackingConfidence: 0.5,
        });

        this.hands.onResults((results) => this._onResults(results));

        // Start camera
        this.camera = new Camera(this.videoElement, {
            onFrame: async () => {
                await this.hands.send({ image: this.videoElement });
            },
            width: 320,
            height: 240,
        });

        await this.camera.start();
        this.isReady = true;
    }

    _loadMediaPipe() {
        return new Promise((resolve, reject) => {
            if (window.Hands) {
                resolve({ Hands: window.Hands });
                return;
            }
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js';
            script.crossOrigin = 'anonymous';
            script.onload = () => resolve({ Hands: window.Hands });
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    _loadCamera() {
        return new Promise((resolve, reject) => {
            if (window.Camera) {
                resolve({ Camera: window.Camera });
                return;
            }
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js';
            script.crossOrigin = 'anonymous';
            script.onload = () => resolve({ Camera: window.Camera });
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    _onResults(results) {
        this.lastResults = results;
        this._drawLandmarks(results);
        this._analyzeGestures(results);
    }

    _drawLandmarks(results) {
        const ctx = this.gestureCtx;
        const w = this.gestureCanvas.width;
        const h = this.gestureCanvas.height;

        ctx.clearRect(0, 0, w, h);

        ctx.save();
        ctx.drawImage(this.videoElement, 0, 0, w, h);
        ctx.restore();

        if (!results.multiHandLandmarks) return;

        const connections = [
            [0, 1], [1, 2], [2, 3], [3, 4],
            [0, 5], [5, 6], [6, 7], [7, 8],
            [5, 9], [9, 10], [10, 11], [11, 12],
            [9, 13], [13, 14], [14, 15], [15, 16],
            [13, 17], [17, 18], [18, 19], [19, 20],
            [0, 17],
        ];

        const handStroke = ['rgba(124, 91, 245, 0.7)', 'rgba(245, 75, 174, 0.7)'];
        const tipFill = ['#7c5bf5', '#f54bae'];

        results.multiHandLandmarks.forEach((landmarks, hi) => {
            ctx.strokeStyle = handStroke[hi % 2];
            ctx.lineWidth = 2;
            for (const [a, b] of connections) {
                ctx.beginPath();
                ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
                ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
                ctx.stroke();
            }

            for (const lm of landmarks) {
                ctx.beginPath();
                ctx.arc(lm.x * w, lm.y * h, 3, 0, Math.PI * 2);
                ctx.fillStyle = tipFill[hi % 2];
                ctx.fill();
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        });

        // Connector between two wrists
        if (results.multiHandLandmarks.length === 2) {
            const a = results.multiHandLandmarks[0][0];
            const b = results.multiHandLandmarks[1][0];
            ctx.strokeStyle = 'rgba(75, 245, 200, 0.7)';
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(a.x * w, a.y * h);
            ctx.lineTo(b.x * w, b.y * h);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }

    _analyzeGestures(results) {
        // Tick cooldowns
        if (this._swipeCooldown > 0) this._swipeCooldown--;
        if (this._pinchCooldown > 0) this._pinchCooldown--;
        if (this._burstCooldown > 0) this._burstCooldown--;
        if (this._resetCooldown > 0) this._resetCooldown--;
        if (this._shockwaveCooldown > 0) this._shockwaveCooldown--;

        const s = this.state;
        // Reset one-shot events
        s.swipeDirection = null;
        s.burstTrigger = false;
        s.shockwaveTrigger = false;
        s.resetTrigger = false;
        s.paletteTrigger = false;
        s.templateTrigger = null;

        const hands = results.multiHandLandmarks;
        if (!hands || hands.length === 0) {
            s.handCount = 0;
            s.twoHandsActive = false;
            s.gestureLabel = 'none';
            s.isFist = s.isPinch = s.isPoint = s.isPeace = s.isThumbsUp = s.isRock = false;
            this._wristHistory.length = 0;
            return;
        }

        s.handCount = hands.length;

        // Two-hand metrics
        if (hands.length === 2) {
            const w0 = hands[0][0];
            const w1 = hands[1][0];
            s.twoHandDistance = Math.min(1, this._dist2D(w0, w1) / 0.8);
            s.twoHandsActive = true;
        } else {
            s.twoHandsActive = false;
        }

        // Primary hand pose
        const lm = hands[0];
        const wrist = lm[0];
        const thumbTip = lm[4];
        const indexTip = lm[8];
        const pinkyTip = lm[20];
        const middleMcp = lm[9];

        // Mirrored x so motion matches a front-camera preview
        s.prevWristX = s.wristX;
        s.wristX = 1 - wrist.x;
        s.wristY = wrist.y;
        s.wristZ = wrist.z || 0;

        // Spread thumb→pinky
        s.spread = Math.min(1, this._dist2D(thumbTip, pinkyTip) / 0.4);

        // Per-finger extended detection
        const extended = this._fingersExtended(lm);
        s.fingersExtended = extended;
        const [thumbExt, indexExt, middleExt, ringExt, pinkyExt] = extended;
        const extendedCount = extended.filter(Boolean).length;

        // Pinch (thumb tip ↔ index tip), keeps middle up to disambiguate from fist
        const pinchDist = this._dist2D(thumbTip, indexTip);
        const isPinch = pinchDist < 0.05 && middleExt;
        if (isPinch && !s.isPinch && this._pinchCooldown <= 0) {
            this._pinchCooldown = 25;
            s.paletteTrigger = true;
            if (this.onColorChange) this.onColorChange();
        }
        s.isPinch = isPinch;

        // Fist: nothing extended
        s.isFist = extendedCount === 0;

        // Point: only index extended
        s.isPoint = indexExt && !middleExt && !ringExt && !pinkyExt;

        // Peace: index + middle only
        s.isPeace = indexExt && middleExt && !ringExt && !pinkyExt;

        // Rock: index + pinky only
        s.isRock = indexExt && !middleExt && !ringExt && pinkyExt;

        // Thumbs up: only thumb extended
        s.isThumbsUp = thumbExt && !indexExt && !middleExt && !ringExt && !pinkyExt;

        // Wrist roll
        const ang = { x: middleMcp.x - wrist.x, y: middleMcp.y - wrist.y };
        s.wristAngle = Math.atan2(ang.x, -ang.y);

        // Hand vertical tilt (-1..1)
        s.handTilt = Math.max(-1, Math.min(1, (middleMcp.y - wrist.y) * 4 + 1));

        // Swipe — track wrist horizontal motion
        this._wristHistory.push({ x: s.wristX, t: performance.now() });
        if (this._wristHistory.length > 10) this._wristHistory.shift();
        if (this._swipeCooldown <= 0 && this._wristHistory.length >= 6) {
            const first = this._wristHistory[0];
            const last = this._wristHistory[this._wristHistory.length - 1];
            const dx = last.x - first.x;
            const dt = (last.t - first.t) / 1000;
            const speed = Math.abs(dx) / Math.max(0.001, dt);
            if (s.spread > 0.5 && speed > 1.4 && Math.abs(dx) > 0.18) {
                if (dx > 0) {
                    s.swipeDirection = 'right';
                    s.templateTrigger = 'next';
                    if (this.onTemplateNext) this.onTemplateNext();
                } else {
                    s.swipeDirection = 'left';
                    s.templateTrigger = 'prev';
                    if (this.onTemplatePrev) this.onTemplatePrev();
                }
                this._swipeCooldown = 25;
                this._wristHistory.length = 0;
            }
        }

        // Point → burst
        if (s.isPoint && this._burstCooldown <= 0) {
            this._burstCooldown = 35;
            s.burstTrigger = true;
            const origin = {
                x: (1 - indexTip.x - 0.5) * 8,
                y: (0.5 - indexTip.y) * 6,
                z: (indexTip.z || 0) * 4,
            };
            if (this.onBurst) this.onBurst(origin, 1.0);
        }

        // Rock → shockwave
        if (s.isRock && this._shockwaveCooldown <= 0) {
            this._shockwaveCooldown = 60;
            s.shockwaveTrigger = true;
            if (this.onShockwave) this.onShockwave({ x: 0, y: 0, z: 0 });
        }

        // Thumbs up → reset
        if (s.isThumbsUp && this._resetCooldown <= 0) {
            this._resetCooldown = 60;
            s.resetTrigger = true;
            if (this.onReset) this.onReset();
        }

        // Compose label (one-shots first)
        if (s.swipeDirection) s.gestureLabel = `swipe_${s.swipeDirection}`;
        else if (s.shockwaveTrigger) s.gestureLabel = 'rock';
        else if (s.resetTrigger) s.gestureLabel = 'thumbs_up';
        else if (s.burstTrigger || s.isPoint) s.gestureLabel = 'point';
        else if (s.isPeace) s.gestureLabel = 'peace';
        else if (s.isPinch) s.gestureLabel = 'pinch';
        else if (s.isThumbsUp) s.gestureLabel = 'thumbs_up';
        else if (s.isRock) s.gestureLabel = 'rock';
        else if (s.twoHandsActive) s.gestureLabel = 'two_hands';
        else if (s.isFist) s.gestureLabel = 'fist';
        else if (s.spread > 0.6) s.gestureLabel = 'open';
        else s.gestureLabel = 'neutral';
    }

    /** Returns [thumb, index, middle, ring, pinky] booleans. */
    _fingersExtended(lm) {
        const wrist = lm[0];
        const test = (tipIdx, pipIdx) => {
            const dTip = this._dist2D(lm[tipIdx], wrist);
            const dPip = this._dist2D(lm[pipIdx], wrist);
            return dTip > dPip * 1.05;
        };
        return [
            test(4, 3),
            test(8, 6),
            test(12, 10),
            test(16, 14),
            test(20, 18),
        ];
    }

    _dist2D(a, b) {
        return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
    }

    _dist(a, b) {
        return Math.sqrt(
            (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + ((a.z || 0) - (b.z || 0)) ** 2
        );
    }

    getState() {
        return this.state;
    }
}
