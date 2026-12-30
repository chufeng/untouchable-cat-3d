import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  BONE_IDX,
  createFelineSkeleton,
  assignFelineSkinWeights,
  createSkinnedFurShellMaterial
} from "./cat_rig.js";
import { FelineBrain } from "./cat_brain.js";

const BASE_YAW = -2.54;

function createMicroFurBumpTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const grain = 120 + Math.floor(Math.random() * 22);
    d[i] = grain;
    d[i + 1] = grain;
    d[i + 2] = grain;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  ctx.lineWidth = 1.35;
  ctx.lineCap = "round";
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const angle = -0.35 + (Math.random() - 0.5) * 0.55;
    const len = 3.5 + Math.random() * 5.5;
    const bright =
      Math.random() > 0.45 ? 168 + Math.floor(Math.random() * 48) : 78 + Math.floor(Math.random() * 35);
    ctx.strokeStyle = `rgba(${bright},${bright},${bright},0.42)`;

    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -10 || x + ox > size + 10 || y + oy < -10 || y + oy > size + 10) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + dx, y + oy + dy);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  return tex;
}

function buildEyeFurRoughnessMap(sourceImage) {
  const w = Math.min(1024, sourceImage.width || 1024);
  const h = Math.min(1024, sourceImage.height || 1024);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(sourceImage, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const isPinkNose = r > 205 && g > 105 && g < 185 && b > 125 && r - g > 38;

    let roughByte = 246;
    if (lum < 78) roughByte = 20;
    else if (isPinkNose) roughByte = 122;

    d[i] = roughByte;
    d[i + 1] = roughByte;
    d[i + 2] = roughByte;
    d[i + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  return tex;
}

/**
 * 植绒柔光 + 实时 3D 静态坐标空间动态表情着色器 (vRestPos Facial Expression Shader)：
 * - 精准定位实测的左眼 (1.129, 1.130, -0.222) 与右眼 (1.149, 1.178, 0.154)
 * - 无任何漂浮贴片、零穿模！直接在高模双眼与脸颊上实时绘制：
 *   1. 自动眨眼 + 嫌弃半眯死鱼眼 + 怒目八字斜眉 (uLidTop / uLidTilt)
 *   2. 吸猫眯眼笑弧线 + 粉嫩脸颊腮红 (uLidBottom / uBlush)
 *   3. 喷水瞳孔地震缩小 (uShock) + CPU 死机漩涡眼 (uGlitchTime)
 */
function applyPlushExpressionShader(material, fuzzHex = 0xffe8cc, lidHex = 0xe98331) {
  const uniforms = {
    uFuzzColor: { value: new THREE.Color(fuzzHex) },
    uFuzzStrength: { value: 0.40 },
    uLidColor: { value: new THREE.Color(lidHex) },
    uLidTop: { value: 0.0 },
    uLidBottom: { value: 0.0 },
    uLidTilt: { value: 0.0 },
    uBlush: { value: 0.08 },
    uShock: { value: 0.0 },
    uGlitchTime: { value: 0.0 }
  };
  material.userData.exprUniforms = uniforms;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `varying vec3 vRestPos;\n` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvRestPos = position;`
      );

    shader.fragmentShader =
      `
      varying vec3 vRestPos;
      uniform vec3 uFuzzColor;
      uniform float uFuzzStrength;
      uniform vec3 uLidColor;
      uniform float uLidTop;
      uniform float uLidBottom;
      uniform float uLidTilt;
      uniform float uBlush;
      uniform float uShock;
      uniform float uGlitchTime;

      float plushHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      // 在单只眼睛的局部归一化坐标 (ez = 水平向外为正, ey = 垂直向上为正) 上合成真实卡通眼睑/斜眉/惊恐瞳孔/死机漩涡
      vec3 evalCatEye(vec3 col, float ez, float ey, float eyeMask) {
        if (eyeMask < 0.01) return col;
        float r2 = ez * ez + ey * ey;

        // 1. 喷水惊恐：瞳孔地震急剧缩小成针眼白底
        if (uShock > 0.05) {
          float sclera = smoothstep(0.95, 0.42, r2);
          float pupil = smoothstep(0.11, 0.04, r2);
          vec3 shockCol = mix(vec3(0.97, 0.96, 0.95), vec3(0.06, 0.04, 0.04), pupil);
          col = mix(col, shockCol, sclera * uShock * eyeMask * 0.92);
        }

        // 2. CPU 死机：霓虹漩涡晕眩眼 @_@
        if (uGlitchTime > 0.0) {
          float r = sqrt(r2);
          float ang = atan(ey, ez);
          float spiral = sin(r * 18.0 - ang * 2.0 - uGlitchTime * 16.0);
          vec3 gCol = mix(vec3(0.0, 0.92, 1.0), vec3(1.0, 0.16, 0.42), step(0.0, spiral));
          col = mix(col, gCol, smoothstep(0.95, 0.35, r2) * eyeMask * 0.85);
        }

        // 3. 上眼睑下拉 + 怒目/嫌弃斜眉线 (ez < 0 为靠近鼻梁内眼角，uLidTilt > 0 让内眼角压低形成怒目 V 眉！)
        float topLine = 1.08 - uLidTop * 2.05 + ez * uLidTilt * 0.72;
        float topLid = smoothstep(topLine - 0.14, topLine + 0.06, ey);
        // 眼睑边缘深棕睫毛描边，让半眯眼/怒眉表情在远距离也一眼清晰！
        float topLash = smoothstep(0.16, 0.03, abs(ey - topLine)) * smoothstep(0.04, 0.18, uLidTop);

        // 4. 下眼睑弧形上扬 (吸猫开心弯弯眼 ^ ^)
        float smileArch = -0.26 * (ez * ez);
        float botLine = -1.12 + uLidBottom * 1.95 + smileArch;
        float botLid = smoothstep(botLine + 0.14, botLine - 0.06, ey);
        float botLash = smoothstep(0.16, 0.03, abs(ey - botLine)) * smoothstep(0.08, 0.25, uLidBottom);

        float lidCover = clamp(max(topLid, botLid), 0.0, 1.0) * eyeMask;
        float lashLine = clamp(max(topLash, botLash), 0.0, 1.0) * eyeMask;

        col = mix(col, uLidColor, lidCover * 0.96);
        col = mix(col, vec3(0.16, 0.09, 0.06), lashLine * 0.92);
        return col;
      }
      ` + shader.fragmentShader;

    // 在光照计算前替换 diffuseColor.rgb，使动态眼睑/腮红与猫咪真实绒毛拥有完全一致的光影立体感！
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      // 仅对正脸区域 (x > 1.02) 计算双眼动态表情与粉红腮红
      if (vRestPos.x > 1.00) {
        // 左眼 (靠镜头侧 z < 0): center (1.129, 1.130, -0.222), radiusY=0.112, radiusZ=0.125
        float ezL = -(vRestPos.z - (-0.222)) / 0.125; // 向外(更负Z)为正，靠近鼻梁为负
        float eyL = (vRestPos.y - 1.130) / 0.112;
        float maskL = smoothstep(1.22, 0.85, ezL * ezL + eyL * eyL) * smoothstep(1.03, 1.08, vRestPos.x);
        diffuseColor.rgb = evalCatEye(diffuseColor.rgb, ezL, eyL, maskL);

        // 右眼 (z > 0): center (1.149, 1.178, +0.154), radiusY=0.108, radiusZ=0.115
        float ezR = (vRestPos.z - 0.154) / 0.115; // 向外(更正Z)为正，靠近鼻梁为负
        float eyR = (vRestPos.y - 1.178) / 0.108;
        float maskR = smoothstep(1.22, 0.85, ezR * ezR + eyR * eyR) * smoothstep(1.05, 1.10, vRestPos.x);
        diffuseColor.rgb = evalCatEye(diffuseColor.rgb, ezR, eyR, maskR);

        // 脸颊粉嫩腮红 (位于双眼下方略外侧)
        if (uBlush > 0.01) {
          float bL = exp(-dot(vRestPos - vec3(1.11, 0.96, -0.33), vRestPos - vec3(1.11, 0.96, -0.33)) / 0.022);
          float bR = exp(-dot(vRestPos - vec3(1.13, 1.01, 0.25), vRestPos - vec3(1.13, 1.01, 0.25)) / 0.022);
          float bAmt = clamp((bL + bR) * uBlush * 0.58, 0.0, 0.65);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.38, 0.54), bAmt);
        }
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `
      vec3 viewDirV = normalize(vViewPosition);
      vec3 normV = normalize(normal);
      float ndv = clamp(dot(viewDirV, normV), 0.0, 1.0);
      float rimFuzz = pow(1.0 - ndv, 2.75);
      float microFluff = 0.82 + 0.36 * plushHash(floor(gl_FragCoord.xy * 0.75));
      float furMask = smoothstep(0.25, 0.75, roughnessFactor);
      gl_FragColor.rgb += uFuzzColor * (rimFuzz * microFluff * uFuzzStrength * furMask);

      if (uGlitchTime > 0.0) {
        float scan = sin(gl_FragCoord.y * 0.28 + uGlitchTime * 42.0);
        float hi = step(0.72, scan);
        float lo = step(scan, -0.78);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.0, 0.92, 1.0), hi * 0.40);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.16, 0.35), lo * 0.38);
      }
      #include <dithering_fragment>
      `
    );
  };
  material.customProgramCacheKey = () => "plush-expr-skinned-v3";
}

function buildVariantTexture(sourceImage, mode) {
  const canvas = document.createElement("canvas");
  const w = sourceImage.width || 1024;
  const h = sourceImage.height || 1024;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(sourceImage, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  if (mode === "cow") {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isPinkNose = r > 205 && g > 105 && g < 185 && b > 125 && r - g > 38;
      const isDarkEye = lum < 82;
      if (isPinkNose || isDarkEye) continue;

      if (r - b > 58 && lum < 212) {
        d[i] = 40;
        d[i + 1] = 40;
        d[i + 2] = 48;
      } else {
        const boost = Math.min(252, lum * 1.1 + 20);
        d[i] = boost;
        d[i + 1] = boost;
        d[i + 2] = Math.min(255, boost + 3);
      }
    }
  } else if (mode === "void") {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 75 && r > g) {
        d[i] = 255;
        d[i + 1] = 212;
        d[i + 2] = 42;
      } else if (lum > 240 && Math.abs(r - b) < 18) {
        continue;
      } else {
        d[i] = Math.round(lum * 0.14 + 18);
        d[i + 1] = Math.round(lum * 0.13 + 16);
        d[i + 2] = Math.round(lum * 0.19 + 26);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  return tex;
}

export class LiquidCat {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.rotation.y = BASE_YAW;
    this.scene.add(this.group);

    this.skin = "orange";
    this.baseX = 0;
    this.baseXVel = 0;
    this.spinAngle = 0;
    this.spinTimer = 0;
    this.time = 0;
    this.physAccumulator = 0;

    this.loaded = false;
    this.rig = null;
    this.brain = new FelineBrain();
    this.variantTextures = {};
    this.plushMaterial = null;
    this.shellMaterials = [];
    this.furBumpTex = createMicroFurBumpTexture();

    // 实时防穿模身体碰撞球（供手部四点碰撞体做表面外推，杜绝手穿进猫脖子/肚子！）
    this.colliders = [
      { boneIdx: BONE_IDX.HEAD, center: new THREE.Vector3(), radius: 0.56 },
      { boneIdx: BONE_IDX.CHEST, center: new THREE.Vector3(), radius: 0.50 },
      { boneIdx: BONE_IDX.SPINE_WAIST, center: new THREE.Vector3(), radius: 0.48 },
      { boneIdx: BONE_IDX.SPINE_BACK, center: new THREE.Vector3(), radius: 0.48 },
      { boneIdx: BONE_IDX.TAIL_MID, center: new THREE.Vector3(), radius: 0.22 }
    ];

    this._loadSkinnedCat();
  }

  get activeReactionPart() {
    return this.brain.bb.activePart;
  }

  get activeReactionIntensity() {
    const p = this.brain.bb.activePart;
    return p !== "none" ? this.brain.bb.partIntensity[p] : 0;
  }

  get currentEmote() {
    return this.brain.exprCurrent.emote;
  }

  getCollisionSpheres() {
    if (!this.loaded || !this.rig) return [];
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      this.rig.bones[c.boneIdx].getWorldPosition(c.center);
    }
    return this.colliders;
  }

  _loadSkinnedCat() {
    const loader = new GLTFLoader();
    loader.load(
      "/models/cat_h35_rigged.glb",
      (gltf) => {
        const rawBox = new THREE.Box3();
        const sourceMeshes = [];
        gltf.scene.traverse((child) => {
          if (child.isMesh && child.geometry) {
            sourceMeshes.push(child);
            child.geometry.computeBoundingBox();
            rawBox.union(child.geometry.boundingBox);
          }
        });

        const rawSize = new THREE.Vector3();
        const rawCenter = new THREE.Vector3();
        rawBox.getSize(rawSize);
        rawBox.getCenter(rawCenter);
        const uniformScale = 2.56 / Math.max(rawSize.x, 0.001);

        this.rig = createFelineSkeleton();
        this.group.add(this.rig.rootBone);

        sourceMeshes.forEach((srcMesh) => {
          const geo = srcMesh.geometry.clone();
          geo.deleteAttribute("skinIndex");
          geo.deleteAttribute("skinWeight");

          const normMat = new THREE.Matrix4();
          normMat.makeScale(uniformScale, uniformScale, uniformScale);
          normMat.setPosition(
            -rawCenter.x * uniformScale,
            -rawBox.min.y * uniformScale,
            -rawCenter.z * uniformScale
          );
          geo.applyMatrix4(normMat);
          geo.computeVertexNormals();

          assignFelineSkinWeights(geo);

          const origMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
          const baseMap = origMat?.map || null;
          let eyeFurRoughnessMap = null;

          if (baseMap) {
            baseMap.colorSpace = THREE.SRGBColorSpace;
            this.variantTextures.orange = baseMap;
            this.variantTextures.calico = baseMap;
            if (baseMap.image) {
              eyeFurRoughnessMap = buildEyeFurRoughnessMap(baseMap.image);
              this.variantTextures.cow = buildVariantTexture(baseMap.image, "cow");
              this.variantTextures.void = buildVariantTexture(baseMap.image, "void");
            }
          }

          this.plushMaterial = new THREE.MeshPhysicalMaterial({
            map: baseMap,
            roughnessMap: eyeFurRoughnessMap,
            roughness: 1.0,
            metalness: 0.0,
            clearcoat: 0.0,
            bumpMap: this.furBumpTex,
            bumpScale: 0.032,
            sheen: 1.0,
            sheenRoughness: 0.55,
            sheenColor: new THREE.Color(0xfff0dc),
            envMapIntensity: 0.18
          });
          applyPlushExpressionShader(this.plushMaterial, 0xffe8cc, 0xeb8433);

          const skinnedCat = new THREE.SkinnedMesh(geo, this.plushMaterial);
          skinnedCat.castShadow = true;
          skinnedCat.receiveShadow = true;
          skinnedCat.bind(this.rig.skeleton);
          this.group.add(skinnedCat);

          if (baseMap && eyeFurRoughnessMap) {
            const shells = [
              { level: 0.3, offset: 0.010 },
              { level: 0.65, offset: 0.020 },
              { level: 1.0, offset: 0.030 }
            ];
            shells.forEach(({ level, offset }) => {
              const sm = createSkinnedFurShellMaterial(baseMap, eyeFurRoughnessMap, level, offset);
              const shellMesh = new THREE.SkinnedMesh(geo, sm);
              shellMesh.renderOrder = 2;
              shellMesh.bind(this.rig.skeleton);
              this.group.add(shellMesh);
              this.shellMaterials.push(sm);
            });
          }
        });

        this.loaded = true;
        this.setSkin(this.skin);
      },
      undefined,
      (err) => {
        console.error("Failed to load cat_h35_rigged.glb:", err);
      }
    );
  }

  setSkin(skin) {
    this.skin = skin;
    const palette = {
      orange: { fuzz: 0xffe8cc, sheen: 0xfff0dc, lid: 0xeb8433 },
      cow:    { fuzz: 0xf1f5f9, sheen: 0xffffff, lid: 0x30303a },
      void:   { fuzz: 0x6366f1, sheen: 0x818cf8, lid: 0x1e1a2c },
      calico: { fuzz: 0xffe8d4, sheen: 0xfff2e2, lid: 0xeb8433 }
    }[skin] || { fuzz: 0xffe8cc, sheen: 0xfff0dc, lid: 0xeb8433 };

    if (this.plushMaterial) {
      const tex = this.variantTextures[skin] || this.variantTextures.orange;
      if (tex) {
        this.plushMaterial.map = tex;
        this.plushMaterial.needsUpdate = true;
      }
      this.plushMaterial.sheenColor.setHex(palette.sheen);
      if (this.plushMaterial.userData.exprUniforms) {
        this.plushMaterial.userData.exprUniforms.uFuzzColor.value.setHex(palette.fuzz);
        this.plushMaterial.userData.exprUniforms.uLidColor.value.setHex(palette.lid);
      }
      this.shellMaterials.forEach((sm) => {
        if (tex) sm.uniforms.uMap.value = tex;
        sm.uniforms.uFuzzTint.value.setHex(palette.sheen);
      });
    }
  }

  triggerSpin() {
    this.spinTimer = 0.85;
  }

  getMouthWorldPos(outVec = new THREE.Vector3()) {
    if (this.rig) {
      this.rig.bones[BONE_IDX.HEAD].getWorldPosition(outVec);
      outVec.y -= 0.16;
      return outVec;
    }
    outVec.set(1.1, 0.45, 0.08);
    return this.group.localToWorld(outVec);
  }

  getHeadScreenAnchor(outVec = new THREE.Vector3()) {
    if (this.rig) {
      this.rig.bones[BONE_IDX.HEAD].getWorldPosition(outVec);
      outVec.y += 0.68;
      return outVec;
    }
    outVec.set(0.82, 1.72, 0);
    return this.group.localToWorld(outVec);
  }

  checkTouchResult(handWorldPos, handApproach, catState) {
    const localHand = this.group.worldToLocal(handWorldPos.clone());
    const horizDist = Math.hypot(localHand.x * 0.76, localHand.z);

    if (catState.mode === "cpu_error") {
      if (horizDist < 1.95 && localHand.y < 2.4) {
        return { hit: true, reason: "cpu_deadlock" };
      }
    }

    if (catState.mode === "belly_trap") {
      if (horizDist < 1.75 && localHand.y < 1.9) {
        return { hit: false, trapTriggered: true };
      }
    }

    if (catState.sprayFreezeTimer > 0) {
      if (handApproach === "top" && horizDist < 1.75) {
        return { hit: true, reason: "spray_hardened_top" };
      }
      return { hit: false, dodgeType: "archA" };
    }

    if (catState.eatTimer > 0) {
      if (catState.singleKibbleVulnerable && localHand.y < 0.85 && horizDist < 1.75) {
        return { hit: true, reason: "eating_belly_open" };
      }
      return {
        hit: false,
        dodgeType: catState.singleKibbleVulnerable ? "pancake" : "chewDodge"
      };
    }

    if (catState.canShadowSlide && !catState.tapeTrapped && horizDist < 2.0) {
      return { hit: false, dodgeType: "slide" };
    }

    const part = this.brain.bb.activePart;
    if (part.includes("Paw")) return { hit: false, dodgeType: "paw" };
    if (part === "tail") return { hit: false, dodgeType: "tail" };
    if (part === "head") return { hit: false, dodgeType: "head" };
    if (part === "waistSide") return { hit: false, dodgeType: "waist" };
    if (part === "bellyUnder") return { hit: false, dodgeType: "archA" };
    if (part === "backTop") return { hit: false, dodgeType: "pancake" };

    return {
      hit: false,
      dodgeType: handApproach === "belly" ? "archA" : "pancake"
    };
  }

  applyKneadImpulse(worldDeltaX, worldDeltaY) {
    const part = this.brain.bb.activePart;
    if (part === "head") {
      this.brain.applyStartleImpulse(BONE_IDX.HEAD, -0.25, -0.03);
    } else if (part === "tail") {
      this.brain.applyStartleImpulse(BONE_IDX.TAIL_BASE, 0.35, 0);
    } else if (part.includes("Paw")) {
      const idx =
        part === "frontPawR" ? BONE_IDX.FRONT_LEG_R :
        part === "frontPawL" ? BONE_IDX.FRONT_LEG_L :
        part === "hindPawR" ? BONE_IDX.HIND_LEG_R : BONE_IDX.HIND_LEG_L;
      this.brain.applyStartleImpulse(idx, part.startsWith("front") ? -0.35 : 0.35, 0.04);
    } else {
      this.brain.applyStartleImpulse(
        BONE_IDX.SPINE_WAIST,
        THREE.MathUtils.clamp(worldDeltaX * 0.1, -0.2, 0.2),
        THREE.MathUtils.clamp(worldDeltaY * 0.03, -0.04, 0.04)
      );
    }
  }

  update(dt, handInfo, catState) {
    this.time += dt;
    const clampedDt = Math.min(dt, 0.05);

    // 感知层读取玩家真实的意图落点 (intentPos)，确保防穿模把手表层外推后不会导致猫咪误判“手离开”而抖动！
    const probePos = handInfo.intentPos || handInfo.pos;
    const localHand = this.group.worldToLocal(probePos.clone());
    const proximity = Math.max(0, 1 - Math.hypot(localHand.x * 0.62, (localHand.y - 0.78) * 0.65, localHand.z * 0.85) / 2.25);

    this.brain.perceive(localHand, clampedDt, catState, handInfo.pouncing);
    this.brain.computeTargetPose(this.time, catState);

    const FIXED_DT = 1 / 120;
    this.physAccumulator = Math.min(this.physAccumulator + clampedDt, FIXED_DT * 8);

    while (this.physAccumulator >= FIXED_DT) {
      this.physAccumulator -= FIXED_DT;

      if (
        catState.canShadowSlide &&
        !catState.tapeTrapped &&
        catState.mode !== "cpu_error" &&
        catState.mode !== "fever" &&
        catState.sprayFreezeTimer <= 0
      ) {
        if (proximity > 0.25) {
          const pushDir = probePos.x <= this.group.position.x ? 1 : -1;
          this.baseXVel += pushDir * proximity * 16.0 * FIXED_DT;
        } else {
          this.baseXVel += -this.baseX * 3.2 * FIXED_DT;
        }
      } else {
        this.baseXVel += (catState.tapeX - this.baseX) * 10.0 * FIXED_DT;
      }
      this.baseXVel *= Math.pow(0.08, FIXED_DT);
      this.baseX = THREE.MathUtils.clamp(this.baseX + this.baseXVel * FIXED_DT, -2.0, 2.0);

      if (this.spinTimer > 0) {
        this.spinTimer -= FIXED_DT;
        this.spinAngle += FIXED_DT * 24.0;
      } else {
        this.spinAngle = THREE.MathUtils.lerp(this.spinAngle, 0, 1 - Math.pow(0.001, FIXED_DT));
      }

      if (this.loaded && this.rig) {
        this.brain.stepAndApplyToBones(
          FIXED_DT,
          this.rig.bones,
          this.rig.restLocalPos,
          catState.evadeSpeed,
          catState.sprayFreezeTimer > 0
        );
      }
    }

    this.group.position.x = this.baseX;
    this.group.rotation.y = BASE_YAW + this.spinAngle;

    // 同步动态表情 Uniforms 到高模着色器
    const u = this.plushMaterial?.userData?.exprUniforms;
    if (u) {
      const e = this.brain.exprCurrent;
      u.uLidTop.value = e.lidTop;
      u.uLidBottom.value = e.lidBottom;
      u.uLidTilt.value = e.lidTilt;
      u.uBlush.value = e.blush;
      u.uShock.value = e.shock;
      u.uGlitchTime.value = catState.mode === "cpu_error" ? this.time : 0.0;
    }
  }
}
