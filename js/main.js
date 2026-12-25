/* =============================================
   main.js — App Bootstrap & Animation Loop
   ============================================= */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { ParticleSystem } from './particles.js';
import { GestureController } from './gestures.js';
import { UIController } from './ui.js';

// ── Globals ──
let renderer, scene, camera, composer, particleSystem, gestureController, ui;
let clock;
let mouseX = 0, mouseY = 0;

// ── Init ──
async function init() {
    ui = new UIController();
    ui.setLoadingStatus('Initializing Three.js...');

    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0f);
    scene.fog = new THREE.FogExp2(0x0a0a0f, 0.035);

    // Camera
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 12);

    // Renderer
    const canvas = document.getElementById('particleCanvas');
    renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;

    // Post-processing (Bloom)
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));

    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        1.5,   // strength
        0.4,   // radius
        0.85   // threshold
    );
    composer.addPass(bloomPass);

    // Ambient background particles (faint stars)
    _createBackgroundStars();

    // Particle system
    ui.setLoadingStatus('Generating particles...');
    particleSystem = new ParticleSystem(scene);

    // Clock
    clock = new THREE.Clock();

    // UI callbacks
    ui.onTemplateChange = (template) => {
        particleSystem.setTemplate(template);
    };

    // Gesture controller
    ui.setLoadingStatus('Loading hand tracking...');
    gestureController = new GestureController();

    gestureController.onColorChange = () => {
        particleSystem.cycleColor();
        ui.flashAction('Color shift', '🤏');
    };
    gestureController.onTemplateNext = () => {
        const t = ui.cycleTemplate(1);
        if (t) {
            particleSystem.setTemplate(t);
            ui.flashAction(`Next: ${t}`, '➡️');
        }
    };
    gestureController.onTemplatePrev = () => {
        const t = ui.cycleTemplate(-1);
        if (t) {
            particleSystem.setTemplate(t);
            ui.flashAction(`Prev: ${t}`, '⬅️');
        }
    };
    gestureController.onBurst = (origin, strength) => {
        particleSystem.burst(origin, strength * 1.4, 7);
        ui.flashAction('Burst', '☄️');
    };
    gestureController.onShockwave = (origin) => {
        particleSystem.shockwave(origin);
        ui.flashAction('Shockwave', '💥');
    };
    gestureController.onReset = () => {
        particleSystem.resetOrientation();
        ui.flashAction('Reset', '👍');
    };

    // Init gesture (webcam)
    try {
        const videoEl = document.getElementById('webcamVideo');
        const gestureCanvas = document.getElementById('gestureCanvas');
        gestureCanvas.width = 320;
        gestureCanvas.height = 240;

        await gestureController.init(videoEl, gestureCanvas);
        ui.showCameraPreview();
        ui.updateGestureStatus('none');
    } catch (err) {
        console.warn('Camera not available:', err);
        ui.updateGestureStatus('none');
        document.getElementById('gestureText').textContent = 'Camera unavailable — use buttons below';
    }

    // Mouse fallback for rotation
    document.addEventListener('mousemove', (e) => {
        mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
        mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    });

    // Resize
    window.addEventListener('resize', onResize);

    // Hide loading
    ui.setLoadingStatus('Ready!');
    setTimeout(() => ui.hideLoading(), 600);

    // Start loop
    animate();
}

function _createBackgroundStars() {
    const count = 1500;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 80;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 80;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 80;
        sizes[i] = 0.3 + Math.random() * 0.7;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.PointsMaterial({
        color: 0x444466,
        size: 0.15,
        transparent: true,
        opacity: 0.5,
        sizeAttenuation: true,
    });

    scene.add(new THREE.Points(geo, mat));
}

// ── Animation Loop ──
function animate() {
    requestAnimationFrame(animate);

    const delta = clock.getDelta();

    // Read gesture state
    if (gestureController.isReady) {
        const gs = gestureController.getState();

        if (gs.handCount > 0) {
            // Expansion from spread / fist
            if (gs.isFist) {
                particleSystem.setExpansion(0.15);
            } else if (gs.isPeace) {
                // Peace sign engages a gravity well at hand position
                particleSystem.setExpansion(1.2);
            } else {
                const expansion = 0.4 + gs.spread * 2.2;
                particleSystem.setExpansion(expansion);
            }

            // Rotation: wrist roll
            particleSystem.setRotation(gs.wristAngle * 1.5);

            // Tilt: vertical wrist position drives X-axis tilt
            particleSystem.setTilt((gs.wristY - 0.5) * -1.4);

            // Zoom:
            //   • Two hands → spread distance controls scale 0.7..1.8
            //   • Single hand → wrist depth (z) gives subtle zoom
            if (gs.twoHandsActive) {
                particleSystem.setZoom(0.7 + gs.twoHandDistance * 1.1);
            } else {
                // mediapipe wrist.z is roughly negative when hand is closer to camera
                const zNorm = Math.max(-0.4, Math.min(0.4, gs.wristZ));
                particleSystem.setZoom(1.0 - zNorm * 1.2);
            }

            // Peace sign → enable attractor following the hand
            if (gs.isPeace) {
                const ax = (gs.wristX - 0.5) * 8;
                const ay = (0.5 - gs.wristY) * 6;
                particleSystem.setAttractor({ x: ax, y: ay, z: 0 }, 1.5);
            } else {
                particleSystem.setAttractor(null, 0);
            }
        } else {
            particleSystem.setExpansion(1.0);
            particleSystem.setAttractor(null, 0);
            particleSystem.setZoom(1.0);
            particleSystem.setTilt(0);
        }

        ui.updateGestureStatus(gs.gestureLabel);
    }

    // Mouse fallback camera movement
    camera.position.x += (mouseX * 1.5 - camera.position.x) * 0.02;
    camera.position.y += (-mouseY * 1.0 - camera.position.y) * 0.02;
    camera.lookAt(0, 0, 0);

    // Update particles
    particleSystem.update(delta);

    // Render
    composer.render();

    // FPS
    ui.updateFPS();
}

// ── Resize ──
function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
}

// ── Start ──
init().catch(console.error);
