    uniform float uTime;
    uniform float uGlitch;
    uniform int uMode;
    uniform float uWobbleAmplitude;
    uniform float uWobbleFrequency;
    uniform int uDeformMode;
    uniform float uDeformSymmetry;
    uniform float uGlitchFactor;
    uniform float uIridescenceFactor;
    uniform float uFresnelPower;
    uniform float uNoiseSpeed;
    uniform int uBlendMode;
    uniform float uHueShiftOffset;
    uniform float uNoiseDensity;
    uniform float uSheenStrength;
    uniform float uWaveSpeed;
    uniform float uGlitchJitter;
    varying vec3 vNormalW;
    varying vec3 vPosW;
    varying vec3 vPosL;

    float hash(vec3 p) {
      return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
    }

    void main() {
      vec3 pos = position;

      // Subtle "void glitch" displacement
      if (uGlitch > 0.0) {
        float n = hash(normal + uTime);
        float wobble = sin(uTime * 18.0 + n * 6.2831) * 0.5 + 0.5;
        pos += normal * (wobble * uGlitch * uGlitchFactor * 0.22);
      }

      // Mode 2 (Neon-Wire): dynamic pulsing wireframe swell
      if (uMode == 2) {
        pos += normal * sin(uTime * 4.0 + position.y * 8.0) * 0.015;
      }

      // Mode 3 (Crystal): refractive facet shifts
      if (uMode == 3) {
        float crystalFacet = step(0.5, fract((position.x - position.y + position.z) * 6.0));
        pos += normal * (crystalFacet * 0.012 * sin(uTime * 2.0));
      }

      // Mode 4 (Abyssal): swirling gravity vortex
      if (uMode == 4) {
        float angle = uTime * 1.5 + position.y * 5.0;
        float s = sin(angle);
        float c = cos(angle);
        pos.x = position.x * c - position.z * s;
        pos.z = position.x * s + position.z * c;
        pos.xz *= (0.95 + 0.05 * sin(uTime * 2.0));
      }

      // Mode 5 (Plasma): radial pulse
      if (uMode == 5) {
        float r = length(position);
        pos += normal * sin(uTime * 3.0 - r * 6.0) * 0.04;
      }

      // Mode 7 (Quantum): phase displacement on slices
      if (uMode == 7) {
        float band = floor(position.y * 8.0) / 8.0;
        pos += vec3(sin(uTime * 4.0 + band * 14.0), 0.0, cos(uTime * 4.0 + band * 14.0)) * 0.03;
      }

      // Mode 10 (Glacial): sharp facet breathing
      if (uMode == 10) {
        float facet = step(0.5, fract((position.x + position.y + position.z) * 5.0));
        pos += normal * facet * sin(uTime * 1.8 + position.y * 7.0) * 0.025;
      }

      // Mode 12 (Solar-Flare): turbulent heat swell
      if (uMode == 12) {
        float flare = sin(uTime * 5.0 + position.y * 10.0) * cos(uTime * 3.0 + position.x * 8.0);
        pos += normal * flare * 0.035;
      }

      // Mode 14 (Bismuth): stair-stepped crystalline extrusion
      if (uMode == 14) {
        float stepLevel = floor(position.y * 10.0) / 10.0;
        pos += normal * (sin(stepLevel * 5.0 + uTime * 2.0) * 0.015);
      }

      // Mode 16 (Retro-Grid): geometric breathing along axes
      if (uMode == 16) {
        float wave = sin(uTime * 2.5 + position.x * 3.0) * cos(uTime * 2.5 + position.z * 3.0);
        pos += normal * wave * 0.015;
      }

      // Mode 17 (Cosmic-Foam): bubbling high-frequency foam swell
      if (uMode == 17) {
        float bubbly = hash(position * 6.0 + vec3(uTime * 1.5));
        pos += normal * (bubbly * 0.035);
      }

      // Mode 21 (Cosmic-Foam Drift): slow sliding cellular tide
      if (uMode == 21) {
        float cellA = hash(floor(position * 8.0 + vec3(uTime * 0.7, -uTime * 0.35, uTime * 0.2)));
        float cellB = sin((position.x + position.z) * 10.0 + uTime * 1.4) * 0.5 + 0.5;
        pos += normal * (cellA * cellB * 0.045);
        pos.xz += vec2(sin(uTime * 0.7 + position.y * 4.0), cos(uTime * 0.55 + position.x * 3.0)) * 0.012;
      }

      // Mode 18 (Holographic): retro CRT scanline coordinate shift
      if (uMode == 18) {
        pos.x += sin(position.y * 30.0 + uTime * 10.0) * 0.005;
      }

      // Mode 19 (Void-Glitch): coordinates snap on discrete intervals
      if (uMode == 19) {
        float snapTime = floor(uTime * 8.0);
        float trigger = step(0.85, hash(vec3(snapTime)));
        if (trigger > 0.5) {
          pos = floor(pos * 8.0) / 8.0;
        }
      }

      // Mode 20 (Hyper-Prism): complex multi-dimensional ripple
      if (uMode == 20) {
        pos += normal * sin(uTime * 6.0 + (position.x + position.y + position.z) * 12.0) * 0.025;
      }

      // Mode 22 (Cosmic-Foam Vortex): spiraling bubble current
      if (uMode == 22) {
        float angle = atan(position.z, position.x) + uTime * 1.1 + position.y * 2.6;
        float radius = length(position.xz);
        float current = sin(angle * 4.0 + radius * 12.0 - uTime * 2.3);
        pos += normal * current * 0.04;
        float s = sin(current * 0.04);
        float c = cos(current * 0.04);
        pos.xz = vec2(pos.x * c - pos.z * s, pos.x * s + pos.z * c);
      }

      // Mode 23 (Cosmic-Foam Bloom): breathing star-cell expansion
      if (uMode == 23) {
        float radial = length(position);
        float bloom = pow(sin(uTime * 1.6 - radial * 9.0) * 0.5 + 0.5, 2.0);
        float speckle = hash(position * 14.0 + vec3(floor(uTime * 2.0)));
        pos += normal * (bloom * 0.05 + step(0.92, speckle) * 0.025);
      }

      // Mode 24 (Stardust Labyrinth): vertex step ripple
      if (uMode == 24) {
        float r = length(position.xz);
        float stepWave = floor(sin(uTime * 3.0 - r * 8.0) * 4.0) / 4.0;
        pos += normal * stepWave * 0.025;
      }

      // Mode 25 (Matrix Cascade): vertical snapping waves
      if (uMode == 25) {
        float slice = floor(position.x * 12.0) / 12.0;
        float cascade = fract(uTime * 1.5 - slice * 0.5);
        pos.y += step(0.6, cascade) * sin(uTime * 10.0 + position.y * 30.0) * 0.015;
      }

      // Mode 26 (Supernova Amber): turbulent flame swell
      if (uMode == 26) {
        float flare = sin(uTime * 4.0 * uNoiseSpeed + position.y * 12.0) * cos(uTime * 2.0 * uNoiseSpeed + position.x * 6.0);
        pos += normal * flare * 0.035;
      }

      // Mode 27 (Glitch-Void Lattice): snappy grid offset
      if (uMode == 27) {
        float snapTime = floor(uTime * 12.0 * uNoiseSpeed);
        if (step(0.9, hash(vec3(snapTime))) > 0.5) {
          pos += normal * (sin(uTime * 50.0) * 0.03 * uGlitchFactor);
        }
      }

      // Mode 28 (Cyber-Punk Synth): scanning horizontal vibration
      if (uMode == 28) {
        pos += normal * sin(uTime * 3.0 * uNoiseSpeed + position.y * 7.0) * 0.012;
      }

      // Mode 29 (Quantum Singularity): gravitational coordinate warp
      if (uMode == 29) {
        float dist = length(position.xz);
        pos.xz *= (1.0 - 0.15 * (1.0 - smoothstep(0.0, 1.2, dist)) * (sin(uTime * 3.0 * uNoiseSpeed) * 0.5 + 0.5));
      }

      // Mode 30 (Cosmic Firefly): gentle surface breathe
      if (uMode == 30) {
        pos += normal * sin(uTime * 1.5 * uWaveSpeed + position.y * 5.0) * 0.008;
      }

      // Mode 31 (Void-weave Silk): slow elegant breathing wave motion
      if (uMode == 31) {
        pos += normal * sin(uTime * 1.2 * uWaveSpeed + position.y * 3.0) * 0.025;
      }

      // Mode 32 (Dimension-rift): snap or tear along rift lines
      if (uMode == 32) {
        float rift = step(0.78, sin(position.x * 6.0 + position.y * 3.0));
        pos += normal * rift * 0.035 * sin(uTime * 2.5 * uWaveSpeed);
      }

      // Mode 33 (Neon-Pulse Overload): dynamic expansion and snapping spikes (wireframe)
      if (uMode == 33) {
        float snapTime = floor(uTime * 8.0 * uWaveSpeed);
        float spike = step(0.92, hash(position * 10.0 + vec3(snapTime)));
        pos += normal * spike * 0.06 * uGlitchFactor;
      }

      // Glitch Jitter vertex warp (only if the shader natively supports glitching)
      if (uGlitchJitter > 0.0 && uGlitch > 0.0) {
        float snapTime = floor(uTime * 20.0);
        float trigger = step(0.95 - 0.05 * uGlitchJitter, hash(vec3(snapTime)));
        if (trigger > 0.5) {
          pos.x += sin(position.y * 150.0 + uTime * 10.0) * 0.02 * uGlitchJitter * (uGlitch * 4.0);
        }
      }

      // DNA Modifiers: Wobble
      if (uWobbleAmplitude > 0.0) {
        float n = hash(normal + uTime);
        float w = sin(uTime * uWobbleFrequency * uWaveSpeed + n * 6.2831) * 0.5 + 0.5;
        pos += normal * (w * uWobbleAmplitude);
      }

      // DNA Modifiers: Deformation
      if (uDeformMode == 1) {
        float angle = pos.y * uDeformSymmetry * 1.5;
        float s = sin(angle);
        float c = cos(angle);
        pos.xz = vec2(pos.x * c - pos.z * s, pos.x * s + pos.z * c);
      } else if (uDeformMode == 2) {
        float squeeze = 1.0 - sin(pos.y * 3.14159 * 0.5) * 0.4 * uDeformSymmetry * 0.15;
        pos.x *= squeeze;
        pos.z *= squeeze;
      } else if (uDeformMode == 3) {
        float bulge = 1.0 + cos(pos.y * 3.14159) * 0.3 * uDeformSymmetry * 0.15;
        pos.x *= bulge;
        pos.z *= bulge;
      } else if (uDeformMode == 4) {
        float ripple = 1.0 + sin(pos.y * uDeformSymmetry * 5.0 + uTime * 3.0 * uWaveSpeed) * 0.08;
        pos.x *= ripple;
        pos.z *= ripple;
      }

      vec4 worldPos = modelMatrix * vec4(pos, 1.0);
      vPosW = worldPos.xyz;
      vPosL = position;
      vNormalW = normalize(mat3(modelMatrix) * normal);

      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  
