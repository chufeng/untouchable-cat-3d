import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function buildHandSkeletonAndWeights(geometry) {
  const posAttr = geometry.attributes.position;
  const vCount = posAttr.count;
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  geometry.computeBoundingBox();
  const minX = geometry.boundingBox.min.x;
  const maxX = geometry.boundingBox.max.x;
  const span = Math.max(0.001, maxX - minX);

  const knuckleX = minX + span * 0.62;
  const midJointX = minX + span * 0.80;

  const rootBone = new THREE.Bone();
  rootBone.name = "Hand_Root";
  rootBone.position.set(minX + span * 0.25, 0, 0);

  const fingerBaseBone = new THREE.Bone();
  fingerBaseBone.name = "Fingers_Base";
  fingerBaseBone.position.set(knuckleX - rootBone.position.x, -0.02, 0);
  rootBone.add(fingerBaseBone);

  const fingerTipBone = new THREE.Bone();
  fingerTipBone.name = "Fingers_Tip";
  fingerTipBone.position.set(midJointX - knuckleX, -0.04, 0);
  fingerBaseBone.add(fingerTipBone);

  rootBone.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([rootBone, fingerBaseBone, fingerTipBone]);

  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const u = (x - minX) / span;

    const wTip = smoothstep(0.74, 0.88, u);
    const wMid = smoothstep(0.54, 0.72, u) * (1 - wTip);
    const wRoot = Math.max(0, 1 - wMid - wTip);
    const sum = wRoot + wMid + wTip;

    const b = i * 4;
    skinIndices[b] = 0;
    skinIndices[b + 1] = 1;
    skinIndices[b + 2] = 2;
    skinIndices[b + 3] = 0;

    skinWeights[b] = wRoot / sum;
    skinWeights[b + 1] = wMid / sum;
    skinWeights[b + 2] = wTip / sum;
    skinWeights[b + 3] = 0;
  }

  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));

  return { rootBone, fingerBaseBone, fingerTipBone, skeleton };
}

export class PlayerHand {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.pivots = new THREE.Group();
    this.group.add(this.pivots);

    // intentPos = 玩家鼠标真正瞄准的 3D 意图点（供猫咪感知层使用）；
    // pos = 经过“手-猫防穿模四点碰撞外推”后的真实渲染位置（手掌和袖口永远不会插进猫身体！）
    this.intentPos = new THREE.Vector3(0.9, 1.35, 0.55);
    this.pos = new THREE.Vector3(0.9, 1.35, 0.85);
    this.prevPos = new THREE.Vector3(0.9, 1.35, 0.85);
    this.approach = "top";

    this.pounceTimer = 0;
    this.recoilTimer = 0;
    this.curlAmount = 0;

    this.handMat = null;
    this.rig = null;

    // 沿整只手分布的 4 个防穿模检测球（指尖、掌心、手腕、毛衣袖口末端）
    this.handCheckNodes = [
      { local: new THREE.Vector3(0.0, 0.0, 0.0), radius: 0.16 },      // 指尖
      { local: new THREE.Vector3(-0.36, 0.02, 0.0), radius: 0.22 },   // 掌心
      { local: new THREE.Vector3(-0.72, 0.04, 0.0), radius: 0.25 },   // 手腕
      { local: new THREE.Vector3(-1.02, 0.04, 0.0), radius: 0.29 }    // 针织毛衣袖口
    ];

    this._buildShadowRing();
    this._loadRefinedHandGlb();
  }

  _buildShadowRing() {
    const ringGeo = new THREE.RingGeometry(0.13, 0.18, 28);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.shadowRingMat = new THREE.MeshBasicMaterial({
      color: 0xff7b42,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide
    });
    this.shadowRing = new THREE.Mesh(ringGeo, this.shadowRingMat);
    this.shadowRing.position.y = 0.018;
    this.scene.add(this.shadowRing);
  }

  _loadRefinedHandGlb() {
    const loader = new GLTFLoader();
    loader.load(
      "/models/hand_h35.glb",
      (gltf) => {
        const rawBox = new THREE.Box3();
        const meshes = [];
        gltf.scene.traverse((child) => {
          if (child.isMesh && child.geometry) {
            meshes.push(child);
            child.geometry.computeBoundingBox();
            rawBox.union(child.geometry.boundingBox);
          }
        });

        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        rawBox.getSize(size);
        rawBox.getCenter(center);

        const scale = 1.32 / Math.max(size.x, 0.001);
        const tipAnchorX = rawBox.min.x + size.x * 0.84;
        const tipAnchorY = center.y - size.y * 0.14;

        meshes.forEach((srcMesh) => {
          const geo = srcMesh.geometry.clone();
          const normMat = new THREE.Matrix4();
          normMat.makeScale(scale, scale, scale);
          normMat.setPosition(
            -tipAnchorX * scale,
            -tipAnchorY * scale,
            -center.z * scale
          );
          geo.applyMatrix4(normMat);
          geo.computeVertexNormals();

          const origMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
          if (origMat?.map) {
            origMat.map.colorSpace = THREE.SRGBColorSpace;
          }

          this.handMat = new THREE.MeshPhysicalMaterial({
            map: origMat?.map || null,
            normalMap: origMat?.normalMap || null,
            roughness: 0.78,
            metalness: 0.0,
            clearcoat: 0.0,
            sheen: 0.55,
            sheenRoughness: 0.65,
            sheenColor: new THREE.Color(0xffe6d8),
            envMapIntensity: 0.25
          });

          this.rig = buildHandSkeletonAndWeights(geo);
          this.pivots.add(this.rig.rootBone);

          const skinnedHand = new THREE.SkinnedMesh(geo, this.handMat);
          skinnedHand.castShadow = true;
          skinnedHand.receiveShadow = true;
          skinnedHand.bind(this.rig.skeleton);
          this.pivots.add(skinnedHand);
        });
      },
      undefined,
      (err) => {
        console.error("Failed to load hand_h35.glb:", err);
      }
    );
  }

  setPointerWorld(worldX, worldY, isFever = false) {
    const clampedX = THREE.MathUtils.clamp(worldX, -2.4, 2.4);
    const clampedY = THREE.MathUtils.clamp(worldY, 0.18, 2.02);

    if (isFever) {
      this.approach = "top";
      this.intentPos.set(clampedX, THREE.MathUtils.clamp(clampedY, 0.42, 1.32), 0.35);
      return;
    }

    const isLowScoop = clampedY < 0.56 && Math.abs(clampedX) < 1.15;
    this.approach = isLowScoop ? "belly" : "top";
    this.intentPos.set(clampedX, clampedY, 0.45);
  }

  triggerPounce() {
    this.pounceTimer = 0.24;
  }

  triggerRecoil() {
    this.recoilTimer = 0.38;
  }

  /**
   * 4 点胶囊体实时防穿模外推算法：
   * 检查【指尖 / 掌心 / 手腕 / 针织袖口】4 个检测球与猫咪【头 / 胸 / 腰 / 臀 / 尾】实时骨骼碰撞球，
   * 若发生穿透则平滑沿镜头前方 (+Z) 与表面外法线方向弹出，彻底杜绝袖口或手腕插进猫身体！
   */
  _resolveCatCollision(candidatePos, catSpheres, isFever) {
    if (!catSpheres || catSpheres.length === 0) return candidatePos;
    const margin = isFever ? 0.01 : 0.09;
    const rotQuat = new THREE.Quaternion().setFromEuler(this.pivots.rotation);
    const worldNode = new THREE.Vector3();
    const diff = new THREE.Vector3();

    for (let iter = 0; iter < 3; iter++) {
      for (let h = 0; h < this.handCheckNodes.length; h++) {
        const hn = this.handCheckNodes[h];
        worldNode.copy(hn.local).applyQuaternion(rotQuat).add(candidatePos);

        for (let c = 0; c < catSpheres.length; c++) {
          const cs = catSpheres[c];
          diff.subVectors(worldNode, cs.center);
          const dist = diff.length();
          const minDist = hn.radius + cs.radius + margin;

          if (dist < minDist) {
            const pen = minDist - dist;
            if (dist < 0.001) {
              diff.set(0, 0.3, 1).normalize();
            } else {
              diff.divideScalar(dist);
            }
            // 偏向朝镜头前方 (+Z) 与外上方滑出，避免把整只手往猫背后推导致更严重的穿模！
            const pushZ = Math.max(diff.z, 0.72);
            const pushDir = new THREE.Vector3(diff.x * 0.35, Math.max(diff.y * 0.55, -0.05), pushZ).normalize();
            candidatePos.addScaledVector(pushDir, pen * 1.05);
          }
        }
      }
      // 防止穿入桌面猫垫以下
      if (candidatePos.y < 0.16) candidatePos.y = 0.16;
    }
    return candidatePos;
  }

  update(dt, time, isFever = false, catSpheres = []) {
    const clampedDt = Math.min(dt, 0.033);
    this.prevPos.copy(this.pos);

    if (this.pounceTimer > 0) this.pounceTimer -= clampedDt;
    if (this.recoilTimer > 0) this.recoilTimer -= clampedDt;

    // 先更新目标旋转角（供防穿模算法精确计算手腕与袖口在世界空间的实时位置）
    const isScoop = this.approach === "belly" && !isFever;
    const targetYaw = isScoop ? 2.48 : 2.66;
    const targetRollX = isScoop ? 2.52 : 0.34;
    const targetPitchZ = isScoop ? 0.14 : -0.18;
    const feverStroke = isFever ? Math.sin(time * 18) * 0.14 : 0;

    const rotLerp = 1 - Math.pow(0.0006, clampedDt);
    this.pivots.rotation.order = "YXZ";
    this.pivots.rotation.y = THREE.MathUtils.lerp(this.pivots.rotation.y, targetYaw, rotLerp);
    this.pivots.rotation.x = THREE.MathUtils.lerp(this.pivots.rotation.x, targetRollX + feverStroke, rotLerp);
    this.pivots.rotation.z = THREE.MathUtils.lerp(this.pivots.rotation.z, targetPitchZ, rotLerp);

    const desired = this.intentPos.clone();

    if (this.recoilTimer > 0) {
      desired.z += 1.35;
      desired.y += 0.5;
      if (this.handMat) this.handMat.emissive.setHex(0x66111e);
    } else {
      if (this.handMat) this.handMat.emissive.setHex(0x000000);
      if (this.pounceTimer > 0) {
        const wave = Math.sin((this.pounceTimer / 0.24) * Math.PI);
        desired.z -= 0.24 * wave;
        desired.y += (this.approach === "belly" ? 0.08 : -0.16) * wave;
      }
      // 实时执行 4 点防穿模外推：确保手掌与针织袖口贴着毛绒表面顺滑绕行，绝不穿进猫身！
      this._resolveCatCollision(desired, catSpheres, isFever);
    }

    const follow = 1 - Math.pow(0.00008, clampedDt);
    this.pos.lerp(desired, follow);
    this.group.position.copy(this.pos);

    const idleBeckon = Math.sin(time * 3.8) * 0.06;
    const targetCurl =
      this.pounceTimer > 0
        ? 0.42
        : isFever
          ? 0.24 + Math.sin(time * 16) * 0.16
          : 0.06 + idleBeckon;
    this.curlAmount = THREE.MathUtils.lerp(this.curlAmount, targetCurl, 1 - Math.pow(0.0004, clampedDt));

    if (this.rig) {
      this.rig.fingerBaseBone.rotation.z = -this.curlAmount * 0.65;
      this.rig.fingerTipBone.rotation.z = -this.curlAmount * 0.95;
    }

    this.shadowRing.position.x = this.intentPos.x;
    this.shadowRing.position.z = this.intentPos.z * 0.4;
    this.shadowRingMat.color.setHex(this.approach === "belly" ? 0xff7b42 : 0x5c8aff);

    return {
      pos: this.pos,
      intentPos: this.intentPos,
      delta: this.pos.clone().sub(this.prevPos),
      approach: this.approach,
      pouncing: this.pounceTimer > 0
    };
  }
}
