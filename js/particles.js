/* =============================================
   particles.js — Particle System Core
   ============================================= */

import * as THREE from 'three';
import { PARTICLE_COUNT, TEMPLATES } from './templates.js';

// Color palettes
const COLOR_PALETTES = [
    // Cosmic Purple
    [
        new THREE.Color(0x7c5bf5),
        new THREE.Color(0xf54bae),
        new THREE.Color(0x4bf5c8),
        new THREE.Color(0x5b8cf5),
    ],
    // Sunset Fire
    [
        new THREE.Color(0xff6b35),
        new THREE.Color(0xf7c948),
        new THREE.Color(0xff3864),
        new THREE.Color(0xffd700),
    ],
    // Ocean Dream
    [
        new THREE.Color(0x00b4d8),
        new THREE.Color(0x0077b6),
        new THREE.Color(0x48cae4),
        new THREE.Color(0x90e0ef),
    ],
    // Aurora
    [
        new THREE.Color(0x2de2a6),
        new THREE.Color(0x6c5ce7),
        new THREE.Color(0x00cec9),
        new THREE.Color(0xffeaa7),
    ],
    // Neon Glow
    [
        new THREE.Color(0xff00ff),
        new THREE.Color(0x00ffff),
        new THREE.Color(0xff0080),
        new THREE.Color(0x80ff00),
    ],
];

// Vertex shader
const vertexShader = `
    attribute float aSize;
    attribute vec3 aColor;
    attribute float aAlpha;
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (200.0 / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
    }
`;

// Fragment shader
const fragmentShader = `
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;

        float glow = 1.0 - smoothstep(0.0, 0.5, d);
        glow = pow(glow, 1.2); // Reduced from 1.5 to 1.2 for less intense glow

        gl_FragColor = vec4(vColor, vAlpha * glow);
    }
`;

export class ParticleSystem {
    constructor(scene) {
        this.scene = scene;
        this.currentPalette = 0;
        this.targetPalette = 0;
        this.paletteTransition = 1;
        this.expansionFactor = 1.0;
        this.targetExpansion = 1.0;
        this.rotationOffset = 0;
        this.targetRotationOffset = 0;
        this.tiltOffset = 0;
        this.targetTiltOffset = 0;
        this.zoomFactor = 1.0;
        this.targetZoom = 1.0;
        this.time = 0;

        // Attractor (gravity-well) state
        this.attractor = { x: 0, y: 0, z: 0 };
        this.attractorStrength = 0;
        this.targetAttractorStrength = 0;

        // Velocity damping for impulse-driven motion (burst, shockwave)
        this.velocityDamping = 0.94;
        this.impulseMagnitude = 0; // visible "energy" amount, decays each frame

        this._initGeometry();
        this._initMaterial();
        this._createPoints();

        // Store base positions (the current template target)
        this.basePositions = new Float32Array(PARTICLE_COUNT * 3);
        this.targetPositions = new Float32Array(PARTICLE_COUNT * 3);
        this.transitioning = false;
        this.transitionProgress = 0;
        this.transitionSpeed = 0.02;

        // Generate initial shape
        this.setTemplate('saturn');
    }

    _initGeometry() {
        this.geometry = new THREE.BufferGeometry();

        this.positions = new Float32Array(PARTICLE_COUNT * 3);
        this.colors = new Float32Array(PARTICLE_COUNT * 3);
        this.sizes = new Float32Array(PARTICLE_COUNT);
        this.alphas = new Float32Array(PARTICLE_COUNT);
        this.velocities = new Float32Array(PARTICLE_COUNT * 3);

        // Random initial scatter
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            this.positions[i * 3] = (Math.random() - 0.5) * 20;
            this.positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
            this.positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
            this.sizes[i] = 1.5 + Math.random() * 2.5;
            this.alphas[i] = 0.4 + Math.random() * 0.6;
            this.velocities[i * 3] = 0;
            this.velocities[i * 3 + 1] = 0;
            this.velocities[i * 3 + 2] = 0;
        }

        this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
        this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
        this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    }

    _initMaterial() {
        this.material = new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
    }

    _createPoints() {
        this.points = new THREE.Points(this.geometry, this.material);
        this.scene.add(this.points);
    }

    setTemplate(name) {
        const generator = TEMPLATES[name];
        if (!generator) return;

        const newPositions = generator();
        this.targetPositions.set(newPositions);
        this.transitioning = true;
        this.transitionProgress = 0;
    }

    cycleColor() {
        this.currentPalette = this.targetPalette;
        this.targetPalette = (this.targetPalette + 1) % COLOR_PALETTES.length;
        this.paletteTransition = 0;
    }

    setExpansion(factor) {
        this.targetExpansion = Math.max(0.1, Math.min(3.0, factor));
    }

    setRotation(angle) {
        this.targetRotationOffset = angle;
    }

    setTilt(angle) {
        this.targetTiltOffset = Math.max(-1.2, Math.min(1.2, angle));
    }

    setZoom(factor) {
        this.targetZoom = Math.max(0.5, Math.min(2.5, factor));
    }

    setAttractor(point, strength) {
        if (point) {
            this.attractor.x = point.x;
            this.attractor.y = point.y;
            this.attractor.z = point.z;
        }
        this.targetAttractorStrength = Math.max(0, Math.min(3, strength || 0));
    }

    /**
     * Apply an outward radial impulse from `origin` to particles within `radius`.
     * Strength scales the velocity boost.
     */
    burst(origin = { x: 0, y: 0, z: 0 }, strength = 1.0, radius = 6) {
        const ox = origin.x, oy = origin.y, oz = origin.z;
        const r2 = radius * radius;
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            const dx = this.positions[i3] - ox;
            const dy = this.positions[i3 + 1] - oy;
            const dz = this.positions[i3 + 2] - oz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > r2 || d2 < 0.0001) continue;
            const d = Math.sqrt(d2);
            const falloff = 1 - d / radius;
            const power = strength * (3 + Math.random() * 2) * falloff;
            this.velocities[i3] += (dx / d) * power;
            this.velocities[i3 + 1] += (dy / d) * power;
            this.velocities[i3 + 2] += (dz / d) * power;
        }
        this.impulseMagnitude = Math.max(this.impulseMagnitude, strength);
    }

    /**
     * Implode then explode — pulls all particles toward origin with a sharp kick,
     * then a stronger outward burst follows on a brief delay.
     */
    shockwave(origin = { x: 0, y: 0, z: 0 }) {
        // Inward kick
        const ox = origin.x, oy = origin.y, oz = origin.z;
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            const dx = ox - this.positions[i3];
            const dy = oy - this.positions[i3 + 1];
            const dz = oz - this.positions[i3 + 2];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
            const power = 4 + Math.random() * 2;
            this.velocities[i3] += (dx / d) * power;
            this.velocities[i3 + 1] += (dy / d) * power;
            this.velocities[i3 + 2] += (dz / d) * power;
        }
        this.impulseMagnitude = 1.5;
        // Outward explosion shortly after
        setTimeout(() => this.burst(origin, 2.0, 10), 220);
    }

    /** Reset orientation, zoom, tilt and clear attractor. */
    resetOrientation() {
        this.targetRotationOffset = 0;
        this.targetTiltOffset = 0;
        this.targetZoom = 1.0;
        this.targetExpansion = 1.0;
        this.targetAttractorStrength = 0;
        this.attractorStrength = 0;
        // damp velocities quickly
        for (let i = 0; i < this.velocities.length; i++) this.velocities[i] *= 0.3;
    }

    update(deltaTime) {
        this.time += deltaTime;

        // Smooth scalar transitions
        this.expansionFactor += (this.targetExpansion - this.expansionFactor) * 0.05;
        this.rotationOffset += (this.targetRotationOffset - this.rotationOffset) * 0.05;
        this.tiltOffset += (this.targetTiltOffset - this.tiltOffset) * 0.05;
        this.zoomFactor += (this.targetZoom - this.zoomFactor) * 0.04;
        this.attractorStrength += (this.targetAttractorStrength - this.attractorStrength) * 0.06;

        // Apply orientation to the points object
        this.points.rotation.y = this.rotationOffset + Math.sin(this.time * 0.2) * 0.002;
        this.points.rotation.x = this.tiltOffset + Math.sin(this.time * 0.15) * 0.1;
        const s = this.zoomFactor;
        this.points.scale.set(s, s, s);

        // Decay impulse meter
        this.impulseMagnitude *= 0.93;

        // Palette transition
        if (this.paletteTransition < 1) {
            this.paletteTransition = Math.min(1, this.paletteTransition + 0.02);
        }

        // Template transition
        if (this.transitioning) {
            this.transitionProgress = Math.min(1, this.transitionProgress + this.transitionSpeed);
            if (this.transitionProgress >= 1) {
                this.transitioning = false;
                this.basePositions.set(this.targetPositions);
            }
        }

        const palette = COLOR_PALETTES[this.targetPalette];
        const prevPalette = COLOR_PALETTES[this.currentPalette];
        const pt = this.paletteTransition;

        const ax = this.attractor.x, ay = this.attractor.y, az = this.attractor.z;
        const aStrength = this.attractorStrength;
        const damping = this.velocityDamping;
        const hasImpulse = this.impulseMagnitude > 0.02;

        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;

            // ── Target shape position ──
            let tx, ty, tz;
            if (this.transitioning) {
                const t = this._easeInOutCubic(this.transitionProgress);
                tx = this.positions[i3] + (this.targetPositions[i3] * this.expansionFactor - this.positions[i3]) * t;
                ty = this.positions[i3 + 1] + (this.targetPositions[i3 + 1] * this.expansionFactor - this.positions[i3 + 1]) * t;
                tz = this.positions[i3 + 2] + (this.targetPositions[i3 + 2] * this.expansionFactor - this.positions[i3 + 2]) * t;
            } else {
                tx = this.basePositions[i3] * this.expansionFactor;
                ty = this.basePositions[i3 + 1] * this.expansionFactor;
                tz = this.basePositions[i3 + 2] * this.expansionFactor;
            }

            // Micro-turbulence
            const turbulence = 0.008;
            tx += Math.sin(this.time * 1.5 + i * 0.01) * turbulence;
            ty += Math.cos(this.time * 1.3 + i * 0.013) * turbulence;
            tz += Math.sin(this.time * 1.1 + i * 0.017) * turbulence;

            // ── Attractor force (gravity well) ──
            if (aStrength > 0.01) {
                const dx = ax - this.positions[i3];
                const dy = ay - this.positions[i3 + 1];
                const dz = az - this.positions[i3 + 2];
                const d2 = dx * dx + dy * dy + dz * dz + 0.5;
                const d = Math.sqrt(d2);
                const f = aStrength / d2;
                this.velocities[i3] += (dx / d) * f;
                this.velocities[i3 + 1] += (dy / d) * f;
                this.velocities[i3 + 2] += (dz / d) * f;
            }

            // ── Apply velocity (impulse-driven motion) ──
            if (hasImpulse || aStrength > 0.01) {
                this.velocities[i3] *= damping;
                this.velocities[i3 + 1] *= damping;
                this.velocities[i3 + 2] *= damping;
                this.positions[i3] += this.velocities[i3] * deltaTime;
                this.positions[i3 + 1] += this.velocities[i3 + 1] * deltaTime;
                this.positions[i3 + 2] += this.velocities[i3 + 2] * deltaTime;
            }

            // ── Lerp toward template target ──
            // Reduce shape pull when impulse is active so particles fly freely.
            const recovery = Math.max(0.02, 0.08 - this.impulseMagnitude * 0.06);
            const lerpFactor = this.transitioning ? 1.0 : recovery;
            this.positions[i3] += (tx - this.positions[i3]) * lerpFactor;
            this.positions[i3 + 1] += (ty - this.positions[i3 + 1]) * lerpFactor;
            this.positions[i3 + 2] += (tz - this.positions[i3 + 2]) * lerpFactor;

            // ── Colors ──
            const colorIdx = i % palette.length;
            const targetColor = palette[colorIdx];
            const prevColor = prevPalette[colorIdx];

            this.colors[i3] = prevColor.r + (targetColor.r - prevColor.r) * pt;
            this.colors[i3 + 1] = prevColor.g + (targetColor.g - prevColor.g) * pt;
            this.colors[i3 + 2] = prevColor.b + (targetColor.b - prevColor.b) * pt;

            // ── Alpha & size ──
            const baseAlpha = 0.5 + 0.3 * Math.sin(this.time * 2 + i * 0.1);
            const collapseAlphaMultiplier = this.expansionFactor < 0.5 ? Math.max(0.4, this.expansionFactor * 1.5) : 1;
            this.alphas[i] = baseAlpha * collapseAlphaMultiplier;

            const baseSize = 1.5 + Math.sin(this.time * 1.5 + i * 0.05) * 0.8;
            const expansionMultiplier = 1 + (this.expansionFactor - 1) * 0.15;
            const collapseMultiplier = this.expansionFactor < 0.5 ? Math.max(0.3, this.expansionFactor * 2) : 1;
            // Energy boost during impulses
            const energyBoost = 1 + this.impulseMagnitude * 0.4;
            this.sizes[i] = baseSize * expansionMultiplier * collapseMultiplier * energyBoost;
        }

        this.geometry.attributes.position.needsUpdate = true;
        this.geometry.attributes.aColor.needsUpdate = true;
        this.geometry.attributes.aAlpha.needsUpdate = true;
        this.geometry.attributes.aSize.needsUpdate = true;
    }

    _easeInOutCubic(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }
}
