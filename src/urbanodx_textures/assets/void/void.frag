    uniform float uTime;
    uniform float uIridescence;
    uniform float opacity;
    uniform vec3 uBaseColor;
    uniform vec3 uColor2;
    uniform int uMode;
    uniform float uPattern;
    uniform float uPatternScale;
    uniform float uColorSkew;
    uniform float uThickness;
    uniform float uGlitch;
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

    // Noise helpers
    float hash21(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    // RGB-to-HSV and HSV-to-RGB conversion helpers
    vec3 rgb2hsv(vec3 c) {
      vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
      vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
      vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
      float d = q.x - min(q.w, q.y);
      float e = 1.0e-10;
      return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
    }

    vec3 hsv2rgb(vec3 c) {
      vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
      vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
      return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
    }

    float hash(vec3 p) {
      return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
    }

    void main() {
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(cameraPosition - vPosW);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), uFresnelPower);

      vec3 pL = vPosL * uNoiseDensity;

      // Color skew applied directly to the theme interpolation
      vec3 cool = mix(uBaseColor, uColor2, clamp(uColorSkew - 0.5, -0.5, 0.5) * 0.5);
      vec3 hot = mix(uColor2, uBaseColor, clamp(0.5 - uColorSkew, -0.5, 0.5) * 0.5);

      if (uBlendMode == 1) { // Add
        cool = clamp(uBaseColor + uColor2 * uColorSkew, 0.0, 1.0);
        hot = clamp(uColor2 + uBaseColor * (1.0 - uColorSkew), 0.0, 1.0);
      } else if (uBlendMode == 2) { // Screen
        cool = 1.0 - (1.0 - uBaseColor) * (1.0 - uColor2 * uColorSkew);
        hot = 1.0 - (1.0 - uColor2) * (1.0 - uBaseColor * (1.0 - uColorSkew));
      } else if (uBlendMode == 3) { // Multiply
        cool = uBaseColor * mix(vec3(1.0), uColor2, uColorSkew);
        hot = uColor2 * mix(vec3(1.0), uBaseColor, 1.0 - uColorSkew);
      } else if (uBlendMode == 4) { // Difference
        cool = abs(uBaseColor - uColor2 * uColorSkew);
        hot = abs(uColor2 - uBaseColor * (1.0 - uColorSkew));
      }

      // Apply hue shift offset if uHueShiftOffset > 0.0
      if (uHueShiftOffset > 0.0) {
        vec3 coolHSV = rgb2hsv(cool);
        coolHSV.x = fract(coolHSV.x + uHueShiftOffset);
        cool = hsv2rgb(coolHSV);

        vec3 hotHSV = rgb2hsv(hot);
        hotHSV.x = fract(hotHSV.x + uHueShiftOffset);
        hot = hsv2rgb(hotHSV);
      }

      vec3 color;

      if (uMode == 1) {
        // CHROME: mirror reflection with metallic bands
        vec3 R = reflect(-V, N);
        float metal = sin(R.y * 10.0 + sin(R.x * 10.0 + uTime) * 3.0) * 0.5 + 0.5;
        vec3 chromeCol = mix(cool, hot, metal);
        color = mix(chromeCol, vec3(1.0), pow(fresnel, 2.0) * 0.8) * (0.8 + 0.4 * metal);
      }
      else if (uMode == 2) {
        // NEON-WIRE: dynamic pulsing neon lines
        float pulse = sin(uTime * 5.0 + vPosL.y * 20.0) * 0.5 + 0.5;
        vec3 neon = mix(cool, hot, pulse);
        color = neon * (1.5 + uIridescence * 2.0);
      }
      else if (uMode == 3) {
        // CRYSTAL: refraction dispersion facets
        vec3 refDir = refract(-V, N, 0.9);
        float rPhase = dot(refDir, vec3(1.0, 0.0, 0.0)) + uTime * 0.5;
        float gPhase = dot(refDir, vec3(0.0, 1.0, 0.0)) + uTime * 0.5;
        float bPhase = dot(refDir, vec3(0.0, 0.0, 1.0)) + uTime * 0.5;
        vec3 dispersion = vec3(
          sin(rPhase * 6.0) * 0.5 + 0.5,
          sin(gPhase * 6.0 + 2.094) * 0.5 + 0.5,
          sin(bPhase * 6.0 + 4.188) * 0.5 + 0.5
        );
        color = mix(cool, hot, dispersion) * (0.3 + fresnel * (1.5 + uIridescence));
        color += dispersion * 0.25;
      }
      else if (uMode == 4) {
        // ABYSSAL: swirling dark gravity vortex bands
        float angle = atan(vPosL.z, vPosL.x);
        float swirl = sin(angle * 4.0 + vPosL.y * 10.0 - uTime * 3.0) * 0.5 + 0.5;
        vec3 abyss = mix(vec3(0.01, 0.005, 0.03), cool * 0.15, swirl);
        color = mix(abyss, hot * 0.3, fresnel * 0.5);
      }
      else if (uMode == 5) {
        // PLASMA: flowing horizontal bands of cool/hot
        float bands = sin((vPosL.y + uTime * 0.6) * 16.0) * 0.5 + 0.5;
        float swirl = noise2(vPosL.xz * 4.0 + uTime * 0.4);
        vec3 mixed = mix(cool, hot, bands * swirl);
        color = mixed * (0.4 + fresnel * (1.0 + uIridescence));
      }
      else if (uMode == 6) {
        // NEBULA: soft cloudy noise + fresnel rim
        float n1 = noise2(vPosL.xy * 3.0 + uTime * 0.2);
        float n2 = noise2(vPosL.yz * 5.0 - uTime * 0.15);
        float n = mix(n1, n2, 0.5);
        vec3 mixed = mix(cool * 0.25, hot, n * 1.2);
        color = mixed + hot * fresnel * (1.2 + uIridescence);
      }
      else if (uMode == 7) {
        // QUANTUM: sharp scanline bands, phase shifts
        float scan = step(0.5, fract((vPosL.y + uTime * 0.5) * 12.0));
        float phase = sin(uTime * 3.0 + vPosL.x * 18.0);
        vec3 mixed = mix(cool, hot, scan * 0.85 + phase * 0.15);
        float glow = fresnel * (1.0 + uIridescence * 2.0);
        color = mixed * (0.35 + glow);
      }
      else if (uMode == 8) {
        // ECLIPSE: black core, intense rim only
        float rim = pow(fresnel, 0.8);
        vec3 rimColor = mix(cool, hot, sin(uTime * 0.8 + rim * 5.0) * 0.5 + 0.5);
        color = rimColor * rim * (1.5 + uIridescence);
      }
      else if (uMode == 9) {
        // CARBON-FIBER - dark woven diagonals with a colored rim
        vec2 weavePos = vPosL.xy * 18.0 * uPatternScale;
        float weaveA = smoothstep(0.42, 0.5, abs(fract(weavePos.x + weavePos.y) - 0.5));
        float weaveB = smoothstep(0.42, 0.5, abs(fract(weavePos.x - weavePos.y) - 0.5));
        float weave = max(weaveA, weaveB);
        float fiber = noise2(vPosL.xy * 24.0 * uPatternScale + vec2(uTime * 0.04, 0.0));
        vec3 graphite = mix(vec3(0.015), vec3(0.13), weave * 0.75 + fiber * 0.25);
        color = graphite + mix(cool, hot, fresnel) * fresnel * (0.55 + uIridescence * 0.35);
      }
      else if (uMode == 10) {
        // GLACIAL - icy facets and hairline cracks
        float facet = floor((vPosL.x + vPosL.y * 0.7 + vPosL.z * 1.3) * 8.0 * uPatternScale) / 8.0;
        float crackA = 1.0 - smoothstep(0.01 * uThickness, 0.055 * uThickness, abs(fract(vPosL.x * 7.0 * uPatternScale + vPosL.y * 5.0 * uPatternScale) - 0.5));
        float crackB = 1.0 - smoothstep(0.01 * uThickness, 0.045 * uThickness, abs(fract(vPosL.z * 9.0 * uPatternScale - vPosL.y * 3.0 * uPatternScale) - 0.5));
        float cracks = max(crackA, crackB);
        vec3 ice = mix(vec3(0.8, 0.95, 1.0), mix(cool, hot, facet), 0.32);
        color = ice * (0.35 + fresnel * (1.2 + uIridescence)) + vec3(0.55, 0.9, 1.0) * cracks * 0.18;
      }
      else if (uMode == 11) {
        // OPAL - pearly cellular flashes
        float cellsA = noise2(vPosL.xy * 8.0 + uTime * 0.08);
        float cellsB = noise2(vPosL.yz * 10.0 - uTime * 0.06);
        float cells = smoothstep(0.32, 0.86, cellsA * cellsB * 1.8);
        vec3 pearl = vec3(0.78, 0.82, 0.9);
        vec3 flash = mix(cool, hot, sin(uTime * 0.9 + cells * 8.0 + fresnel * 4.0) * 0.5 + 0.5);
        color = mix(pearl, flash, cells * 0.9) * (0.42 + fresnel * (1.0 + uIridescence));
      }
      else if (uMode == 12) {
        // SOLAR-FLARE - rolling hot plasma veins
        float veins = sin((vPosL.y + noise2(vPosL.xz * 3.0 + uTime * 0.25)) * 18.0 + uTime * 3.0) * 0.5 + 0.5;
        float ember = noise2(vPosL.xy * 12.0 - uTime * 0.5);
        vec3 core = mix(vec3(0.9, 0.12, 0.02), hot, veins);
        vec3 corona = mix(core, cool, ember * 0.45);
        color = corona * (0.55 + veins * 0.8 + fresnel * (1.3 + uIridescence));
      }
      else if (uMode == 13) {
        // JADE: marbled vein structure
        float veinNoise = noise2(vPosL.xy * 6.0 + noise2(vPosL.zy * 8.0) * 2.0);
        float veins = sin(vPosL.x * 4.0 + vPosL.y * 3.0 + veinNoise * 5.0) * 0.5 + 0.5;
        vec3 deepGreen = vec3(0.01, 0.15, 0.08);
        vec3 jadeMint = mix(cool, hot, veins);
        color = mix(deepGreen, jadeMint, veins * 0.85) * (0.6 + fresnel * (1.2 + uIridescence));
      }
      else if (uMode == 14) {
        // BISMUTH: crystalline stepped rainbow facets
        float steps = floor(vPosL.y * 14.0) / 14.0;
        float angleShift = max(dot(N, vec3(0.0, 1.0, 0.0)), 0.0) * 3.0 + steps * 4.0 + uTime * 0.4;
        vec3 rainbow = vec3(
          sin(angleShift) * 0.5 + 0.5,
          sin(angleShift + 2.094) * 0.5 + 0.5,
          sin(angleShift + 4.188) * 0.5 + 0.5
        );
        color = mix(vec3(0.12, 0.15, 0.18), rainbow, 0.85) * (0.45 + fresnel * (1.5 + uIridescence));
      }
      else if (uMode == 15) {
        // AURORA: flowing violet/neon-green ribbon wave
        float auroraFlow = sin(vPosL.y * 8.0 - uTime * 1.5) * cos(vPosL.x * 6.0 + uTime) * 0.5 + 0.5;
        float waveDistort = noise2(vPosL.xz * 10.0 + uTime * 0.5);
        float wave = smoothstep(0.15, 0.85, auroraFlow * waveDistort * 1.8);
        vec3 baseSky = vec3(0.02, 0.01, 0.06);
        vec3 ribbon = mix(cool, hot, wave);
        color = mix(baseSky, ribbon, wave * 0.9) + ribbon * fresnel * (1.5 + uIridescence);
      }
      else if (uMode == 16) {
        // RETRO-GRID: wireframe coordinate grid
        vec2 gridPos = abs(fract(vPosL.xy * 12.0 * uPatternScale) - 0.5) / (0.08 * uThickness);
        float gridLine = 1.0 - min(gridPos.x, gridPos.y);
        gridLine = clamp(gridLine, 0.0, 1.0);
        vec3 neonColor = mix(cool, hot, sin(vPosL.z * 10.0 + uTime) * 0.5 + 0.5);
        color = neonColor * gridLine * (1.8 + uIridescence * 2.0);
        color += mix(vec3(0.01), neonColor * 0.08, fresnel);
      }
      else if (uMode == 17) {
        // COSMIC-FOAM: deep space foam with twinkling stars
        float spaceNoise = noise2(vPosL.xy * 8.0 - uTime * 0.05);
        vec3 spaceBackground = mix(vec3(0.01, 0.01, 0.04), cool * 0.15, spaceNoise);
        float starsVal = hash21(floor(vPosL.xy * 45.0));
        float twinkle = sin(uTime * 4.0 + starsVal * 100.0) * 0.5 + 0.5;
        float stars = step(0.985, starsVal) * twinkle;
        color = spaceBackground + hot * fresnel * (2.0 + uIridescence) + vec3(1.0, 0.92, 0.65) * stars * 2.5;
      }
      else if (uMode == 21) {
        // COSMIC-FOAM DRIFT: broad cellular islands sliding through dark water
        vec2 driftA = vPosL.xy * 6.0 + vec2(uTime * 0.16, -uTime * 0.09);
        vec2 driftB = vPosL.zy * 8.0 + vec2(-uTime * 0.12, uTime * 0.18);
        float cells = smoothstep(0.18, 0.88, noise2(driftA) * 0.65 + noise2(driftB) * 0.55);
        float veins = 1.0 - smoothstep(0.025, 0.18, abs(cells - 0.52));
        vec3 deep = mix(vec3(0.005, 0.01, 0.035), cool * 0.18, cells);
        vec3 foam = mix(cool, hot, sin(uTime * 0.8 + cells * 7.0) * 0.5 + 0.5);
        color = deep + foam * veins * (0.55 + uIridescence * 0.25) + hot * fresnel * (1.8 + uIridescence);
      }
      else if (uMode == 22) {
        // COSMIC-FOAM VORTEX: spiral streams with fast spark flecks
        float angle = atan(vPosL.z, vPosL.x);
        float radius = length(vPosL.xz);
        float spiral = sin(angle * 5.0 + radius * 18.0 - uTime * 2.2) * 0.5 + 0.5;
        float froth = noise2(vec2(angle * 2.0, radius * 9.0) + vec2(uTime * 0.25, -uTime * 0.18));
        float stream = smoothstep(0.35, 0.92, spiral * froth * 1.35);
        float sparks = step(0.982, hash21(floor(vec2(angle, radius) * 80.0 + uTime * 3.0)));
        vec3 vortex = mix(vec3(0.006, 0.0, 0.03), mix(cool, hot, stream), stream);
        color = vortex * (0.55 + stream * 1.1) + hot * fresnel * (2.1 + uIridescence) + vec3(0.75, 0.95, 1.0) * sparks * 1.8;
      }
      else if (uMode == 23) {
        // COSMIC-FOAM BLOOM: pulsing luminous cells and starburst rims
        float radial = length(vPosL);
        float pulse = sin(uTime * 1.7 - radial * 10.0) * 0.5 + 0.5;
        float cellsA = noise2(vPosL.xy * 10.0 + uTime * 0.12);
        float cellsB = noise2(vPosL.xz * 14.0 - uTime * 0.16);
        float cells = smoothstep(0.28, 0.9, cellsA * cellsB * 1.9 + pulse * 0.25);
        vec3 nebulaBase = mix(vec3(0.01, 0.004, 0.035), cool * 0.24, cellsA);
        vec3 bloomCol = mix(cool, hot, pulse);
        float starburst = pow(fresnel, 1.25) * (0.8 + pulse * 0.9);
        color = nebulaBase + bloomCol * cells * (0.85 + uIridescence * 0.45) + hot * starburst * (1.8 + uIridescence);
      }
      else if (uMode == 24) {
        // STARDUST LABYRINTH - glowing grid with shifting paths and stars
        vec2 grid = abs(fract(vPosL.xy * 8.0 * uPatternScale + vec2(sin(uTime * 0.3), cos(uTime * 0.4)) * 0.5) - 0.5) / (0.05 * uThickness);
        float line = 1.0 - min(grid.x, grid.y);
        line = clamp(line, 0.0, 1.0);
        
        float starsVal = hash21(floor(vPosL.xy * 30.0));
        float twinkle = sin(uTime * 5.0 + starsVal * 100.0) * 0.5 + 0.5;
        float stars = step(0.96, starsVal) * twinkle;
        
        vec3 labyrinthColor = mix(cool, hot, fresnel);
        color = labyrinthColor * (line * 1.5 + stars * 2.0) * (0.8 + fresnel * (1.5 + uIridescence));
        color += mix(vec3(0.01), labyrinthColor * 0.05, fresnel);
      }
      else if (uMode == 25) {
        // MATRIX CASCADE - green/cyan vertical rain
        vec2 st = vPosL.xy * vec2(15.0 * uPatternScale, 30.0);
        float colId = floor(st.x);
        float speed = 2.0 + hash21(vec2(colId)) * 3.0;
        float timeOffset = uTime * speed;
        float rain = fract(st.y / 30.0 + timeOffset * 0.15 + hash21(vec2(colId)) * 10.0);
        
        float drop = smoothstep(0.7, 1.0, rain) * (1.0 - step(0.99, rain));
        float charGlow = step(0.75, fract(sin(floor(st.y) * 45.67 + colId * 89.12)));
        
        vec3 matrixColor = mix(cool, hot, fresnel);
        color = matrixColor * (drop * 2.5 + charGlow * (0.4 / uThickness)) * (0.4 + fresnel * (2.0 + uIridescence));
      }
      else if (uMode == 18) {
        // HOLOGRAPHIC: retro CRT scanlines and rainbow edges
        float scanlines = sin(vPosW.y * 150.0 * uPatternScale) * 0.5 + 0.5;
        float flicker = 0.95 + 0.05 * sin(uTime * 60.0);
        vec3 rainbow = vec3(
          sin(fresnel * 6.28 + uTime) * 0.5 + 0.5,
          sin(fresnel * 6.28 + 2.094 + uTime) * 0.5 + 0.5,
          sin(fresnel * 6.28 + 4.188 + uTime) * 0.5 + 0.5
        );
        color = mix(cool, hot, rainbow) * scanlines * flicker * (0.8 + fresnel * 2.0);
      }
      else if (uMode == 19) {
        // VOID-GLITCH: digital grid cell clipping and blocks
        float block = noise2(floor(vPosL.xy * 8.0) + uTime * 4.0);
        float clipVal = step(0.9, block);
        vec3 glitchCol = mix(cool, hot, block);
        color = glitchCol * (1.0 - clipVal) * (1.2 + fresnel * 2.5);
        if (clipVal > 0.5) {
          color += vec3(1.0) * 0.6;
        }
      }
      else if (uMode == 20) {
        // HYPER-PRISM: high-frequency spectral warping
        float warpVal = noise2(vPosL.xy * 12.0 + vec2(uTime * 1.2, -uTime * 0.8));
        float hue = fract(warpVal + vPosL.z * 3.0 + uTime * 0.3);
        vec3 prismColor = vec3(
          sin(hue * 6.28) * 0.5 + 0.5,
          sin(hue * 6.28 + 2.094) * 0.5 + 0.5,
          sin(hue * 6.28 + 4.188) * 0.5 + 0.5
        );
        color = mix(cool, hot, prismColor) * (0.5 + fresnel * (2.5 + uIridescence * uIridescenceFactor));
        color += prismColor * fresnel * 1.5;
      }
      else if (uMode == 26) {
        // Supernova Amber: swirling plasma flares
        float swirl = noise2(vPosL.xz * 12.0 * uPatternScale + vec2(0.0, uTime * 1.5 * uNoiseSpeed));
        float flares = sin(vPosL.y * 14.0 - uTime * 2.5 * uNoiseSpeed + swirl * 6.28) * 0.5 + 0.5;
        vec3 amberBase = vec3(0.9, 0.45, 0.05) * flares;
        vec3 superColor = mix(amberBase, hot, fresnel);
        color = superColor * (1.2 + fresnel * (2.0 + uIridescence * uIridescenceFactor));
      }
      else if (uMode == 27) {
        // Glitch-Void Lattice: neon lattice with snappy glitch clipping
        vec2 grid = abs(fract(vPosL.xy * 16.0 * uPatternScale) - 0.5) / (0.05 * uThickness);
        float line = 1.0 - min(grid.x, grid.y);
        line = clamp(line, 0.0, 1.0);
        
        float glitchVal = noise2(floor(vPosL.xy * 10.0) + vec2(0.0, floor(uTime * 15.0 * uNoiseSpeed)));
        float clip = step(0.90 - 0.15 * uGlitchFactor, glitchVal);
        vec3 neonColor = mix(cool, hot, sin(uTime * 3.0 * uNoiseSpeed) * 0.5 + 0.5);
        color = neonColor * (line * (1.0 - clip) * 1.8 + clip * 2.5) * (0.8 + fresnel * (2.2 + uIridescence * uIridescenceFactor));
      }
      else if (uMode == 28) {
        // Cyber-Punk Synth: horizontal scanlines over chrome surface
        vec3 R = reflect(-V, N);
        float metal = sin(R.y * 12.0 + sin(R.x * 8.0 + uTime * 0.8 * uNoiseSpeed) * 2.0) * 0.5 + 0.5;
        vec3 metalColor = mix(cool, hot, metal);
        
        float scanline = sin(vPosL.y * 50.0 * uPatternScale - uTime * 6.0 * uNoiseSpeed) * 0.5 + 0.5;
        scanline = step(0.78 - 0.1 * uThickness, scanline);
        
        color = mix(metalColor, hot * 2.0, scanline) * (0.6 + fresnel * (1.8 + uIridescence * uIridescenceFactor));
      }
      else if (uMode == 29) {
        // Quantum Singularity: gravity distortion vortex
        float dist = length(vPosL.xz);
        float angle = atan(vPosL.z, vPosL.x);
        float swirl = sin(angle * 6.0 + dist * 20.0 * uPatternScale - uTime * 3.5 * uNoiseSpeed) * 0.5 + 0.5;
        
        float eventHorizon = 1.0 - smoothstep(0.18, 0.45, dist);
        vec3 singularity = mix(vec3(0.002, 0.0, 0.005), cool, swirl * 0.35);
        color = mix(singularity, hot * (2.5 + uIridescence * uIridescenceFactor), eventHorizon * fresnel);
      }
      else if (uMode == 30) {
        // Cosmic Firefly: twinkling star cluster nodes
        float density = 15.0;
        vec3 cell = floor(pL * density);
        vec3 cellFract = fract(pL * density) - 0.5;
        float cellHash = hash(cell);
        float twinkle = sin(uTime * 3.0 * uWaveSpeed + cellHash * 6.28) * 0.5 + 0.5;
        float size = 0.12 * (1.0 - length(cellFract)) * step(0.94, cellHash) * twinkle;
        vec3 fireflyCol = mix(cool, vec3(1.0, 0.95, 0.6), cellHash);
        color = mix(cool * 0.15, hot, fresnel) * (0.6 + fresnel * 1.5) + fireflyCol * size * 12.0;
      }
      else if (uMode == 31) {
        // Void-weave Silk: anisotropic satin highlights
        float flow = sin(vPosL.y * 5.0 + uTime * 2.0 * uWaveSpeed) * 0.5 + 0.5;
        float stripe = sin(vPosL.x * 30.0 - vPosL.z * 15.0) * 0.5 + 0.5;
        float sheenVal = pow(1.0 - max(dot(N, V), 0.0), 1.5);
        vec3 silkCol = mix(cool * 0.2, hot * 1.5, flow * 0.7 + stripe * 0.3);
        color = silkCol * (0.4 + sheenVal * (1.5 + uIridescence * uIridescenceFactor));
      }
      else if (uMode == 32) {
        // Dimension-rift: fracture lines showing starry void background
        float riftNoise = noise2(pL.xy * 8.0 + vec2(uTime * 0.4 * uWaveSpeed));
        float riftLine = smoothstep(0.48, 0.52, abs(fract(pL.x * 4.0 + riftNoise * 1.5) - 0.5));
        float riftGlow = 1.0 - smoothstep(0.01 * uThickness, 0.08 * uThickness, abs(fract(pL.x * 4.0 + riftNoise * 1.5) - 0.5));
        float stars = step(0.97, hash21(floor(pL.yz * 30.0)));
        float twinkle = sin(uTime * 6.0 + hash21(floor(pL.yz * 30.0)) * 50.0) * 0.5 + 0.5;
        vec3 spaceInside = vec3(0.02, 0.0, 0.08) + vec3(1.0, 0.9, 0.6) * stars * twinkle * 2.5;
        color = mix(cool * 0.05, spaceInside, riftLine);
        color += hot * riftGlow * (3.0 + uIridescence * uIridescenceFactor * 2.0);
      }
      else if (uMode == 33) {
        // Neon-Pulse Overload (Wireframe)
        vec2 grid = abs(fract(pL.xy * 12.0) - 0.5) / (0.06 * uThickness);
        float line = 1.0 - min(grid.x, grid.y);
        line = clamp(line, 0.0, 1.0);
        float pulse = fract(vPosL.y * 3.0 - uTime * 4.0 * uWaveSpeed);
        float pulseGlow = smoothstep(0.7, 1.0, pulse);
        vec3 baseNeon = mix(cool, hot, pulseGlow);
        color = baseNeon * (line * (1.2 + pulseGlow * 3.0)) * (0.8 + fresnel * 2.5);
      }
      else {
        // Default holographic (mode 0): thin-film iridescence over a soft body
        float band = sin(fresnel * 18.0 - uTime * 1.2) * 0.5 + 0.5;
        float hueShift = sin(uTime * 0.9 + fresnel * 8.0 + band * 2.0) * 0.5 + 0.5;
        vec3 holo = mix(cool, hot, hueShift);
        vec3 body = mix(vec3(0.02, 0.03, 0.06), holo, clamp(fresnel * (0.7 + uIridescence) + 0.08, 0.0, 1.0));
        float glow = fresnel * (0.9 + uIridescence * 1.7);
        color = body + glow * holo * 0.7 + holo * band * fresnel * 0.35 * (0.5 + uIridescence);
      }

      // --- Shared holographic edge (all modes): crisp futuristic rim highlight ---
      // A thin, view-dependent bright rim gives every drop a clean glassy silhouette
      // and reads as "energy contained in a shell" without washing out the body.
      float rimEdge = pow(1.0 - max(dot(N, V), 0.0), 4.5);
      color += mix(cool, vec3(1.0), 0.6) * rimEdge * (0.14 + uIridescence * 0.08);

      // Sheen specularity modifier
      if (uSheenStrength > 0.0) {
        vec3 H = normalize(V + N);
        float specular = pow(max(dot(N, H), 0.0), 32.0);
        vec3 sheenColor = mix(vec3(1.0), hot, 0.5);
        color += sheenColor * specular * uSheenStrength;
      }

      // Glitch Jitter color skew/flicker (only if the shader natively supports glitching)
      if (uGlitchJitter > 0.0 && uGlitch > 0.0) {
        float jitterTrigger = step(0.96 - 0.04 * uGlitchJitter, hash21(vec2(floor(uTime * 15.0), 12.34)));
        if (jitterTrigger > 0.5) {
          color = color * (0.8 + 0.2 * sin(uTime * 100.0));
        }
      }

      gl_FragColor = vec4(color, opacity);
    }
  
