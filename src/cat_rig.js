import * as THREE from "three";

/**
 * 16 根真实猫解剖骨架索引表（标准归一化局部空间：+X 为猫头，-X 为猫尾，+Y 为向上，+Z 为猫右侧）
 */
export const BONE_IDX = {
  ROOT: 0,         // 全身重心/伏地升降
  SPINE_BACK: 1,   // 骨盆/后腰
  SPINE_WAIST: 2,  // 核心腰椎（收腰弓背 / 侧凹C形躲手）
  CHEST: 3,        // 胸腔/双肩
  NECK: 4,         // 颈椎（低头/缩脖/探头吃粮）
  HEAD: 5,         // 刚性保护圆头（永不压扁！自然低头、歪头、凝视你的手）
  EAR_L: 6,        // 左耳（独立飞机耳）
  EAR_R: 7,        // 右耳（独立飞机耳）
  TAIL_BASE: 8,    // 尾根（自然收起贴身 / 卷入两腿间）
  TAIL_MID: 9,     // 尾中段
  TAIL_TIP: 10,    // 尾尖
  FRONT_LEG_R: 11, // 前右腿/爪（独立缩手藏胸口 / 揣手猫饼）
  FRONT_LEG_L: 12, // 前左腿/爪
  HIND_LEG_R: 13,  // 后右腿/爪（独立缩后爪 / 伏地折腿）
  HIND_LEG_L: 14,  // 后左腿/爪
  BELLY_SOFT: 15   // 腹底软肉（收腰时紧收上提；骨骼猫饼伏地时贴垫自然舒展）
};

// 基于 cat_h35_rigged.glb 实测解剖切片精确标定的 16 个骨骼枢纽世界位置
export const BONE_REST_WORLD = [
  [0.02, 0.64, 0.0],    // 0: ROOT
  [-0.36, 0.68, -0.04], // 1: SPINE_BACK
  [0.04, 0.72, 0.0],    // 2: SPINE_WAIST
  [0.42, 0.74, 0.02],   // 3: CHEST
  [0.52, 0.76, 0.02],   // 4: NECK (位于圆脑壳与肩背交界处)
  [0.64, 0.84, 0.02],   // 5: HEAD (圆润大头整体枢纽，包络整颗后脑勺无切缝！)
  [0.80, 1.34, -0.25],  // 6: EAR_L
  [0.82, 1.35, 0.22],   // 7: EAR_R
  [-0.74, 0.86, -0.10], // 8: TAIL_BASE
  [-0.96, 1.18, -0.22], // 9: TAIL_MID
  [-1.14, 1.38, -0.30], // 10: TAIL_TIP
  [0.50, 0.44, 0.24],   // 11: FRONT_LEG_R
  [0.58, 0.44, -0.21],  // 12: FRONT_LEG_L
  [-0.44, 0.44, 0.16],  // 13: HIND_LEG_R
  [-0.30, 0.44, -0.31], // 14: HIND_LEG_L
  [0.05, 0.34, 0.0]     // 15: BELLY_SOFT
];

const BONE_PARENTS = [
  -1, // 0: ROOT
  0,  // 1: SPINE_BACK -> ROOT
  0,  // 2: SPINE_WAIST -> ROOT
  2,  // 3: CHEST -> SPINE_WAIST
  3,  // 4: NECK -> CHEST
  4,  // 5: HEAD -> NECK
  5,  // 6: EAR_L -> HEAD
  5,  // 7: EAR_R -> HEAD
  1,  // 8: TAIL_BASE -> SPINE_BACK
  8,  // 9: TAIL_MID -> TAIL_BASE
  9,  // 10: TAIL_TIP -> TAIL_MID
  3,  // 11: FRONT_LEG_R -> CHEST
  3,  // 12: FRONT_LEG_L -> CHEST
  1,  // 13: HIND_LEG_R -> SPINE_BACK
  1,  // 14: HIND_LEG_L -> SPINE_BACK
  2   // 15: BELLY_SOFT -> SPINE_WAIST
];

const BONE_NAMES = [
  "Root", "Spine_Back", "Spine_Waist", "Chest", "Neck", "Head",
  "Ear_L", "Ear_R", "Tail_Base", "Tail_Mid", "Tail_Tip",
  "FrontLeg_R", "FrontLeg_L", "HindLeg_R", "HindLeg_L", "Belly_Soft"
];

/**
 * 构建 16 根解剖级猫骨架并返回 { rootBone, bones, skeleton, restLocalPos }
 */
export function createFelineSkeleton() {
  const bones = [];
  const restLocalPos = [];

  for (let i = 0; i < BONE_REST_WORLD.length; i++) {
    const bone = new THREE.Bone();
    bone.name = BONE_NAMES[i];
    const [wx, wy, wz] = BONE_REST_WORLD[i];
    const pIdx = BONE_PARENTS[i];

    if (pIdx === -1) {
      bone.position.set(wx, wy, wz);
    } else {
      const [px, py, pz] = BONE_REST_WORLD[pIdx];
      bone.position.set(wx - px, wy - py, wz - pz);
      bones[pIdx].add(bone);
    }

    bones.push(bone);
    restLocalPos.push(bone.position.clone());
  }

  bones[0].updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  return {
    rootBone: bones[0],
    bones,
    skeleton,
    restLocalPos
  };
}

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gauss(d, sigma) {
  const k = d / sigma;
  return Math.exp(-k * k);
}

/**
 * 为归一化后的 17,126 顶点猫高模计算解剖分区清晰的 4-bone 蒙皮权重：
 * - 头部刚性化：猫头在低头、歪头、猫饼伏地时 100% 保持圆润可爱，绝不压扁或拉斜五官
 * - 四肢独立化：每只爪子拥有独立清晰权重，摸哪只手就精准缩回哪只爪子
 * - 尾巴三段化：尾巴与臀部清晰隔离，摸尾巴时 3 节尾椎平滑自然卷曲收起贴身
 * - 双耳独立化：可独立压平向后贴成真实飞机耳
 * - 腰腹软肉分化：腰椎负责拱背/侧弯，腹底软肉负责收腰/伏地贴垫
 */
export function assignFelineSkinWeights(geometry) {
  const posAttr = geometry.attributes.position;
  const vCount = posAttr.count;
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const weights = new Float32Array(16);

  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);

    weights.fill(0);

    // 1. 尾巴三段 (x < -0.68 且 y > 0.56，完全独立于后腿)
    const tailMask = smoothstep(-0.68, -0.80, x) * smoothstep(0.54, 0.72, y);
    if (tailMask > 0.001) {
      const tBase = gauss(x - -0.78, 0.16);
      const tMid = gauss(x - -0.98, 0.17);
      const tTip = smoothstep(-1.02, -1.18, x);
      const tSum = Math.max(1e-5, tBase + tMid + tTip);
      weights[BONE_IDX.TAIL_BASE] = tailMask * (tBase / tSum);
      weights[BONE_IDX.TAIL_MID] = tailMask * (tMid / tSum);
      weights[BONE_IDX.TAIL_TIP] = tailMask * (tTip / tSum);
    }

    // 2. 猫头与双耳：实测圆润后脑勺从 x=0.33 起就高出背部 (maxY 1.25->1.47)，
    // 用宽球包络 center=(0.76, 1.06, 0.0), r=(0.66, 0.62, 0.70) 将整颗圆头含后脑勺 100% 锁死为完整刚体！
    const headDist = Math.hypot((x - 0.76) / 0.66, (y - 1.06) / 0.62, (z - 0.0) / 0.70);
    const backSkullBonus = smoothstep(0.30, 0.44, x) * smoothstep(0.84, 1.05, y);
    const headBaseMask = Math.max(
      smoothstep(1.06, 0.76, headDist) * smoothstep(0.38, 0.56, y),
      backSkullBonus
    );

    if (headBaseMask > 0.001) {
      // 双耳严格限定在头顶最高处的两个尖耳尖 (y > 1.42 且集中在 x≈0.82)
      const earHeight = smoothstep(1.42, 1.54, y) * gauss(x - 0.82, 0.15);
      const earL = earHeight * smoothstep(-0.14, -0.26, z) * headBaseMask;
      const earR = earHeight * smoothstep(0.14, 0.26, z) * headBaseMask;
      const earTotal = Math.min(1, earL + earR);

      // 颈窝柔性过渡只落在圆头下缘 (y < 0.86) 与最外缘，后脑勺与整颗圆头 100% 保持刚性零凹陷！
      const neckBand = headBaseMask * (1 - backSkullBonus) * smoothstep(0.74, 1.02, headDist) * (1 - earTotal);
      const skullWeight = Math.max(0, headBaseMask - earTotal - neckBand * 0.6);

      weights[BONE_IDX.EAR_L] += earL;
      weights[BONE_IDX.EAR_R] += earR;
      weights[BONE_IDX.HEAD] += skullWeight;
      weights[BONE_IDX.NECK] += neckBand * 0.6;
    }

    // 3. 四条独立猫腿/小爪子 (y < 0.56，四象限严格分离防止左右脚粘连)
    const legVertMask = 1.0 - smoothstep(0.32, 0.58, y);
    let legTotal = 0;
    if (legVertMask > 0.001) {
      // 前右腿 (camera-side front paw: +0.54, +0.27)
      const dFR = Math.hypot((x - 0.54) / 0.34, (z - 0.27) / 0.28);
      const wFR = legVertMask * smoothstep(1.28, 0.55, dFR) * smoothstep(-0.04, 0.08, z);

      // 前左腿 (+0.64, -0.22)
      const dFL = Math.hypot((x - 0.62) / 0.34, (z + 0.22) / 0.28);
      const wFL = legVertMask * smoothstep(1.28, 0.55, dFL) * smoothstep(0.04, -0.08, z);

      // 后右腿 (-0.49, +0.15)
      const dHR = Math.hypot((x + 0.48) / 0.34, (z - 0.16) / 0.28);
      const wHR = legVertMask * smoothstep(1.28, 0.55, dHR) * smoothstep(-0.10, 0.02, z);

      // 后左腿 (-0.30, -0.34)
      const dHL = Math.hypot((x + 0.32) / 0.34, (z + 0.33) / 0.28);
      const wHL = legVertMask * smoothstep(1.28, 0.55, dHL) * smoothstep(-0.04, -0.16, z);

      weights[BONE_IDX.FRONT_LEG_R] += wFR;
      weights[BONE_IDX.FRONT_LEG_L] += wFL;
      weights[BONE_IDX.HIND_LEG_R] += wHR;
      weights[BONE_IDX.HIND_LEG_L] += wHL;
      legTotal = Math.min(1, wFR + wFL + wHR + wHL);
    }

    // 4. 剩余躯干权重分配给：胸肩 (CHEST)、核心腰椎 (SPINE_WAIST)、骨盆 (SPINE_BACK) 与 腹底软肉 (BELLY_SOFT)
    const claimed = Math.min(1, tailMask + headBaseMask + legTotal);
    const torsoRem = Math.max(0, 1 - claimed);

    if (torsoRem > 0.001) {
      const wBack = gauss(x + 0.42, 0.36);
      const wWaist = gauss(x - 0.04, 0.34);
      const wChest = gauss(x - 0.44, 0.34);

      // 肚皮中段下缘 (y < 0.62, x in [-0.28, 0.34]) 分给 BELLY_SOFT 实现细腻收腰与伏地贴垫
      const bellyZone =
        (1.0 - smoothstep(0.32, 0.68, y)) *
        gauss(x - 0.04, 0.30) *
        (1.0 - legTotal);

      const spineSum = Math.max(1e-5, wBack + wWaist + wChest);
      const spineShare = torsoRem * (1 - bellyZone * 0.72);
      const bellyShare = torsoRem * (bellyZone * 0.72);

      weights[BONE_IDX.SPINE_BACK] += spineShare * (wBack / spineSum);
      weights[BONE_IDX.SPINE_WAIST] += spineShare * (wWaist / spineSum);
      weights[BONE_IDX.CHEST] += spineShare * (wChest / spineSum);
      weights[BONE_IDX.BELLY_SOFT] += bellyShare;
    }

    // 取权重最高的 4 根骨骼并严格归一化到 1.0
    const pairs = [];
    for (let b = 0; b < 16; b++) {
      if (weights[b] > 1e-5) pairs.push([b, weights[b]]);
    }
    if (pairs.length === 0) {
      pairs.push([BONE_IDX.SPINE_WAIST, 1.0]);
    }
    pairs.sort((a, b) => b[1] - a[1]);

    let sum4 = 0;
    const kCount = Math.min(4, pairs.length);
    for (let k = 0; k < kCount; k++) sum4 += pairs[k][1];

    const base = i * 4;
    for (let k = 0; k < 4; k++) {
      if (k < kCount) {
        skinIndices[base + k] = pairs[k][0];
        skinWeights[base + k] = pairs[k][1] / sum4;
      } else {
        skinIndices[base + k] = 0;
        skinWeights[base + k] = 0;
      }
    }
  }

  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
}

/**
 * 共享同一副 16 根骨架的 GPU 蒙皮短绒毛 Shell 着色器（零 CPU 开销，跟着骨骼精准变形！）
 */
export function createSkinnedFurShellMaterial(baseMap, eyeFurRoughnessMap, shellLevel, shellOffset) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: baseMap },
      uRoughMap: { value: eyeFurRoughnessMap },
      uShellLevel: { value: shellLevel },
      uShellOffset: { value: shellOffset },
      uFuzzTint: { value: new THREE.Color(0xfff4e6) },
      uLightDir: { value: new THREE.Vector3(0.42, 0.78, 0.52).normalize() }
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform float uShellOffset;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>

        transformed += normalize(objectNormal) * uShellOffset;
        vNormalV = normalize(normalMatrix * objectNormal);
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D uMap;
      uniform sampler2D uRoughMap;
      uniform float uShellLevel;
      uniform vec3 uFuzzTint;
      uniform vec3 uLightDir;

      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float furNoise(vec2 uv) {
        vec2 grid = uv * 230.0;
        vec2 id = floor(grid);
        vec2 f = fract(grid) - 0.5;
        float r = hash21(id);
        float dist = length(f);
        return smoothstep(0.48, 0.08, dist) * (0.55 + 0.45 * r);
      }

      void main() {
        float furMask = smoothstep(0.55, 0.85, texture2D(uRoughMap, vUv).g);
        if (furMask < 0.05) discard;

        float strand = furNoise(vUv + vec2(uShellLevel * 0.0025, -uShellLevel * 0.0018));
        float densityCut = uShellLevel * 0.62;
        float tipAlpha = smoothstep(densityCut, densityCut + 0.34, strand);
        if (tipAlpha < 0.02) discard;

        vec3 baseCol = texture2D(uMap, vUv).rgb;
        vec3 n = normalize(vNormalV);
        vec3 v = normalize(vViewPos);
        float ndl = dot(n, uLightDir) * 0.5 + 0.5;
        float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 1.85);

        vec3 col = baseCol * (0.68 + 0.44 * ndl);
        col = mix(col, uFuzzTint, rim * 0.46 + uShellLevel * 0.14);

        float alpha = tipAlpha * furMask * (0.20 + 0.50 * rim) * (1.0 - uShellLevel * 0.42);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}
