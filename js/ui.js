/* =============================================
   ui.js — UI Controller
   ============================================= */

export class UIController {
    constructor() {
        this.templateBar = document.getElementById('templateBar');
        this.guideToggle = document.getElementById('guideToggle');
        this.gestureGuide = document.getElementById('gestureGuide');
        this.gestureStatus = document.getElementById('gestureStatus');
        this.gestureIcon = document.querySelector('.gesture-icon');
        this.gestureText = document.getElementById('gestureText');
        this.fpsCounter = document.getElementById('fpsCounter');
        this.loadingScreen = document.getElementById('loadingScreen');
        this.loadingStatus = document.getElementById('loadingStatus');
        this.cameraPreview = document.getElementById('cameraPreview');
        this.actionToast = document.getElementById('actionToast');

        this.currentTemplate = 'saturn';
        this.onTemplateChange = null;

        // Build ordered list of templates from buttons
        this.templates = Array.from(
            this.templateBar.querySelectorAll('.template-btn')
        ).map(b => b.dataset.template);

        this._initEvents();
        this._fpsFrames = 0;
        this._fpsTime = performance.now();
        this._toastTimer = null;
    }

    _initEvents() {
        const buttons = this.templateBar.querySelectorAll('.template-btn');
        buttons.forEach(btn => {
            btn.addEventListener('click', () => {
                const template = btn.dataset.template;
                this.setActiveTemplate(template);
                if (this.onTemplateChange) this.onTemplateChange(template);
            });
        });

        this.guideToggle.addEventListener('click', () => {
            this.gestureGuide.classList.toggle('hidden');
        });

        document.addEventListener('click', (e) => {
            if (!this.gestureGuide.contains(e.target) && !this.guideToggle.contains(e.target)) {
                this.gestureGuide.classList.add('hidden');
            }
        });
    }

    setActiveTemplate(name) {
        this.currentTemplate = name;
        const buttons = this.templateBar.querySelectorAll('.template-btn');
        buttons.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.template === name);
        });
    }

    /** Move to next/prev template; returns the new template name (or null). */
    cycleTemplate(direction) {
        if (!this.templates.length) return null;
        const idx = this.templates.indexOf(this.currentTemplate);
        const next = (idx + direction + this.templates.length) % this.templates.length;
        const name = this.templates[next];
        this.setActiveTemplate(name);
        return name;
    }

    updateGestureStatus(label) {
        const labels = {
            none:        { icon: '✋',  text: 'Show your hand to the camera' },
            neutral:     { icon: '🖐️', text: 'Hand detected' },
            open:        { icon: '🖐️', text: 'Expanding particles' },
            fist:        { icon: '✊',  text: 'Collapsing particles' },
            pinch:       { icon: '🤏',  text: 'Cycling colors' },
            point:       { icon: '☝️',  text: 'Burst!' },
            peace:       { icon: '✌️',  text: 'Gravity well — particles follow your hand' },
            thumbs_up:   { icon: '👍',  text: 'Reset' },
            rock:        { icon: '🤘',  text: 'Shockwave!' },
            two_hands:   { icon: '🙌',  text: 'Zoom — move hands apart / together' },
            swipe_left:  { icon: '⬅️',  text: 'Previous template' },
            swipe_right: { icon: '➡️',  text: 'Next template' },
        };

        const info = labels[label] || labels.none;
        this.gestureIcon.textContent = info.icon;
        this.gestureText.textContent = info.text;
    }

    /** Pop a transient toast confirming a gesture-driven action. */
    flashAction(text, icon = '✨') {
        if (!this.actionToast) return;
        this.actionToast.innerHTML = `<span class="toast-icon">${icon}</span><span>${text}</span>`;
        this.actionToast.classList.add('visible');
        if (this._toastTimer) clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(() => {
            this.actionToast.classList.remove('visible');
        }, 1100);
    }

    updateFPS() {
        this._fpsFrames++;
        const now = performance.now();
        if (now - this._fpsTime >= 1000) {
            this.fpsCounter.textContent = `${this._fpsFrames} FPS`;
            this._fpsFrames = 0;
            this._fpsTime = now;
        }
    }

    setLoadingStatus(text) {
        this.loadingStatus.textContent = text;
    }

    hideLoading() {
        this.loadingScreen.classList.add('hidden');
    }

    showCameraPreview() {
        this.cameraPreview.classList.add('active');
    }
}
