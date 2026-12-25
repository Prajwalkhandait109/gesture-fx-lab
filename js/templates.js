/* =============================================
   templates.js — Shape Template Generators
   ============================================= */

const PARTICLE_COUNT = 10000;

/**
 * Saturn — sphere core + ring
 */
export function generateSaturn(coreRadius = 2.5, ringInner = 3.5, ringOuter = 5.5) {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const coreCount = Math.floor(PARTICLE_COUNT * 0.45);

    // Core sphere
    for (let i = 0; i < coreCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = coreRadius * Math.cbrt(Math.random());
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = r * Math.cos(phi);
    }

    // Ring
    for (let i = coreCount; i < PARTICLE_COUNT; i++) {
        const angle = Math.random() * Math.PI * 2;
        const r = ringInner + Math.random() * (ringOuter - ringInner);
        const tilt = (Math.random() - 0.5) * 0.25;
        positions[i * 3] = r * Math.cos(angle);
        positions[i * 3 + 1] = tilt;
        positions[i * 3 + 2] = r * Math.sin(angle);
    }

    // Tilt the ring
    const tiltAngle = 0.4;
    const cosT = Math.cos(tiltAngle);
    const sinT = Math.sin(tiltAngle);
    for (let i = coreCount; i < PARTICLE_COUNT; i++) {
        const y = positions[i * 3 + 1];
        const z = positions[i * 3 + 2];
        positions[i * 3 + 1] = y * cosT - z * sinT;
        positions[i * 3 + 2] = y * sinT + z * cosT;
    }

    return positions;
}

/** Sphere — uniform spherical shell with thickness */
export function generateSphere(radius = 4) {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = radius + (Math.random() - 0.5) * 0.4;
        positions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = r * Math.cos(phi);
    }
    return positions;
}

/** Galaxy — multi-arm spiral */
export function generateGalaxy(arms = 4, radius = 6) {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const armIdx = i % arms;
        const t = Math.random();
        const r = t * radius;
        const angle = armIdx * (Math.PI * 2 / arms) + r * 0.9 + (Math.random() - 0.5) * 0.4;
        const spread = (1 - t) * 0.6 + 0.05;
        positions[i * 3]     = Math.cos(angle) * r + (Math.random() - 0.5) * spread;
        positions[i * 3 + 1] = (Math.random() - 0.5) * spread * 0.6;
        positions[i * 3 + 2] = Math.sin(angle) * r + (Math.random() - 0.5) * spread;
    }
    return positions;
}

/** Torus */
export function generateTorus(R = 3.5, r = 1.2) {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.random() * Math.PI * 2;
        const rr = r * (0.85 + Math.random() * 0.3);
        positions[i * 3]     = (R + rr * Math.cos(v)) * Math.cos(u);
        positions[i * 3 + 1] =  rr * Math.sin(v);
        positions[i * 3 + 2] = (R + rr * Math.cos(v)) * Math.sin(u);
    }
    return positions;
}

/** DNA-style double helix */
export function generateHelix(turns = 4, height = 8, radius = 2) {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const t = i / PARTICLE_COUNT;
        const strand = i % 2 === 0 ? 0 : Math.PI;
        const angle = t * Math.PI * 2 * turns + strand;
        const y = (t - 0.5) * height;
        const wobble = (Math.random() - 0.5) * 0.25;
        positions[i * 3]     = Math.cos(angle) * (radius + wobble);
        positions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.1;
        positions[i * 3 + 2] = Math.sin(angle) * (radius + wobble);
    }
    return positions;
}

export const TEMPLATES = {
    saturn: generateSaturn,
    sphere: generateSphere,
    galaxy: generateGalaxy,
    torus:  generateTorus,
    helix:  generateHelix,
};

export const TEMPLATE_ORDER = ['saturn', 'sphere', 'galaxy', 'torus', 'helix'];

export { PARTICLE_COUNT };
