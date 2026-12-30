import * as THREE from "three";
import { BONE_IDX } from "./cat_rig.js";

/**
 * 真实猫科动物生物力学行为大脑 (Perceive -> Blackboard with Priority & Hysteresis -> Anatomical Joint Pose + Expression)
 *
 * 关键修复原则：
 *  1. 严格遵循猫科关节旋转：绝不把 Neck / Leg 骨骼向躯干内部平移挤压（根治颈肩折痕与不自然动作！）
 *  2. 主威胁部位优先级仲裁 (Priority Arbitration)：同一时刻只有一个主导闪避动作（避免摸头时又顺带抬爪做出怪姿势）
 *  3. 同步输出动态表情目标 (Expression Target)：自动眨眼、躲手鄙视半眯死鱼眼、摸头/摸爪怒目斜眉、吸猫眯眼笑+腮红、喷水瞳孔缩小、死机漩涡眼！
 */

export const PART_SENSORS = {
  head:       { pos: new THREE.Vector3(0.88, 1.06, 0.04), enterR: 0.90, exitR: 1.15 },
  frontPawL:  { pos: new THREE.Vector3(0.60, 0.18, -0.22), enterR: 0.62, exitR: 0.84 },
  frontPawR:  { pos: new THREE.Vector3(0.54, 0.18, 0.27), enterR: 0.62, exitR: 0.84 },
  hindPawL:   { pos: new THREE.Vector3(-0.32, 0.18, -0.32), enterR: 0.62, exitR: 0.84 },
  hindPawR:   { pos: new THREE.Vector3(-0.48, 0.18, 0.16), enterR: 0.62, exitR: 0.84 },
  tail:       { pos: new THREE.Vector3(-1.02, 1.22, -0.24), enterR: 0.88, exitR: 1.12 },
  bellyUnder: { pos: new THREE.Vector3(0.05, 0.24, 0.04), enterR: 0.76, exitR: 1.00 },
  backTop:    { pos: new THREE.Vector3(0.02, 1.26, 0.02), enterR: 0.88, exitR: 1.12 },
  waistSide:  { pos: new THREE.Vector3(0.04, 0.72, -0.36), enterR: 0.74, exitR: 0.98 }
};

function makeEmptyBonePose() {
  return {
    pos: new THREE.Vector3(),
    rot: new THREE.Vector3(),
    scale: new THREE.Vector3(1, 1, 1)
  };
}

export class FelineBrain {
  constructor() {
    this.bb = {
      activePart: "none",
      activePartHold: 0,
      partIntensity: {
        head: 0,
        frontPawR: 0,
        frontPawL: 0,
        hindPawR: 0,
        hindPawL: 0,
        tail: 0,
        bellyUnder: 0,
        backTop: 0,
        waistSide: 0
      },
      partActive: {
        head: false,
        frontPawR: false,
        frontPawL: false,
        hindPawR: false,
        hindPawL: false,
        tail: false,
        bellyUnder: false,
        backTop: false,
        waistSide: false
      },
      handLocal: new THREE.Vector3(0, 1.5, 2.5),
      handSideZ: -1,
      earTwitchTimer: 2.2,
      earTwitchAmt: 0,
      blinkTimer: 2.6,
      blinkPhase: 0
    };

    // 实时动态表情状态（由 Shader 直接渲染在真实高模双眼与脸颊上，零穿模！）
    this.exprTarget = {
      lidTop: 0.0,     // 0=睁大圆眼, 0.5=嫌弃半眯死鱼眼, 1.0=完全闭眼
      lidBottom: 0.0,  // >0=微笑下眼睑上扬 (^ ^ 开心眯眼笑)
      lidTilt: 0.0,    // >0=怒目八字斜眉(生气), <0=慵懒/委屈下垂
      blush: 0.0,      // 粉嫩腮红强度
      shock: 0.0,      // 喷水惊恐瞳孔地震缩小
      emote: ""        // 漫画头顶微表情贴纸 ("💢" | "😑" | "💦" | "💖" | "✨" | "")
    };
    this.exprCurrent = { ...this.exprTarget };

    this.targets = [];
    this.current = [];
    this.velocity = [];
    for (let i = 0; i < 16; i++) {
      this.targets.push(makeEmptyBonePose());
      this.current.push(makeEmptyBonePose());
      this.velocity.push({
        pos: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        scale: new THREE.Vector3()
      });
    }
  }

  perceive(localHandPos, dt, catState, pouncing = false) {
    const bb = this.bb;
    bb.handLocal.copy(localHandPos);
    bb.handSideZ = localHandPos.z >= 0 ? 1 : -1;

    if (bb.activePartHold > 0) bb.activePartHold -= dt;

    // 真实活体自动眨眼计时器 (每 2.4~4.8 秒眨眼一次，持续 0.14 秒)
    bb.blinkTimer -= dt;
    if (bb.blinkTimer <= 0) {
      bb.blinkPhase = 1.0;
      bb.blinkTimer = 2.4 + Math.random() * 2.4;
    } else if (bb.blinkPhase > 0) {
      bb.blinkPhase = Math.max(0, bb.blinkPhase - dt * 7.2);
    }

    // 偶发真实猫咪耳朵抽动微动作
    bb.earTwitchTimer -= dt;
    if (bb.earTwitchTimer <= 0) {
      bb.earTwitchTimer = 2.8 + Math.random() * 3.8;
      bb.earTwitchAmt = 1.0;
    } else {
      bb.earTwitchAmt = Math.max(0, bb.earTwitchAmt - dt * 7.5);
    }

    const canEvade = catState.mode === "evade" && catState.sprayFreezeTimer <= 0;

    let bestPart = "none";
    let bestScore = 0;

    for (const [partName, cfg] of Object.entries(PART_SENSORS)) {
      if (!canEvade) {
        bb.partActive[partName] = false;
        bb.partIntensity[partName] = 0;
        continue;
      }

      const anchor = cfg.pos.clone();
      if (partName === "waistSide") {
        anchor.z = localHandPos.z >= 0 ? 0.36 : -0.36;
      }

      const dist = localHandPos.distanceTo(anchor);
      const wasActive = bb.partActive[partName];
      const thresh = wasActive ? cfg.exitR : cfg.enterR;
      const isNowActive = dist < thresh;

      let intentValid = true;
      if (partName === "bellyUnder" && localHandPos.y > 0.62) intentValid = false;
      if (partName === "backTop" && localHandPos.y < 0.78) intentValid = false;
      if (partName === "waistSide" && (localHandPos.y < 0.38 || localHandPos.y > 1.12)) intentValid = false;
      if (partName.includes("Paw") && localHandPos.y > 0.52) intentValid = false;
      if (partName === "head" && localHandPos.y < 0.55) intentValid = false;
      if (partName === "bellyUnder" && catState.eatTimer > 0) intentValid = false;

      if (isNowActive && intentValid) {
        bb.partActive[partName] = true;
        const norm = THREE.MathUtils.clamp(1 - dist / cfg.exitR, 0, 1);
        const boost = pouncing ? 0.22 : 0;
        const intensity = Math.min(1.0, Math.pow(norm, 0.78) * 1.25 + boost);
        bb.partIntensity[partName] = intensity;

        const priority =
          partName.includes("Paw") ? 1.28 :
          partName === "tail" ? 1.24 :
          partName === "head" ? 1.20 :
          partName === "bellyUnder" ? 1.15 :
          partName === "backTop" ? 1.06 : 0.96;

        const score = intensity * priority;
        if (score > bestScore) {
          bestScore = score;
          bestPart = partName;
        }
      } else {
        bb.partActive[partName] = false;
        bb.partIntensity[partName] = 0;
      }
    }

    if (bestPart !== "none") {
      if (bb.activePart === "none" || bb.activePartHold <= 0 || bestScore > 0.62) {
        if (bestPart !== bb.activePart) {
          bb.activePart = bestPart;
          bb.activePartHold = 0.24;
        }
      }
    } else if (bb.activePartHold <= 0) {
      bb.activePart = "none";
    }
  }

  computeTargetPose(time, catState) {
    const T = this.targets;
    for (let i = 0; i < 16; i++) {
      T[i].pos.set(0, 0, 0);
      T[i].rot.set(0, 0, 0);
      T[i].scale.set(1, 1, 1);
    }

    const bb = this.bb;
    const I = bb.partIntensity;
    const E = this.exprTarget;

    // 默认自然表情（含活体眨眼）
    const blinkCurve = Math.sin(bb.blinkPhase * Math.PI);
    E.lidTop = blinkCurve * 0.96;
    E.lidBottom = 0.0;
    E.lidTilt = 0.0;
    E.blush = 0.08;
    E.shock = 0.0;
    E.emote = "";

    // 基础活体猫咪微动作：轻缓胸腔呼吸 + 优雅猫尾 S 型摆动 + 偶发抽耳
    const breath = Math.sin(time * 2.5);
    T[BONE_IDX.CHEST].scale.set(1 + breath * 0.012, 1 + breath * 0.015, 1 + breath * 0.015);
    T[BONE_IDX.SPINE_WAIST].pos.y += breath * 0.01;

    const tailSway = Math.sin(time * 2.0);
    const tailSwayLag = Math.sin(time * 2.0 - 0.85);
    T[BONE_IDX.TAIL_BASE].rot.y += tailSway * 0.20;
    T[BONE_IDX.TAIL_MID].rot.y += tailSwayLag * 0.26;
    T[BONE_IDX.TAIL_TIP].rot.y += Math.sin(time * 2.0 - 1.5) * 0.30;

    if (bb.earTwitchAmt > 0.01) {
      T[BONE_IDX.EAR_L].rot.x -= Math.sin(bb.earTwitchAmt * Math.PI) * 0.26;
    }

    // 警觉猫头自然注视你的手（幅度自然克制，不会扭成怪角度）
    if (catState.mode === "evade" && catState.eatTimer <= 0 && catState.wipeTimer <= 0 && bb.activePart !== "head") {
      const toHand = bb.handLocal.clone().sub(new THREE.Vector3(0.84, 1.0, 0.03));
      const lookYaw = THREE.MathUtils.clamp(Math.atan2(-toHand.z, Math.max(0.35, toHand.x + 0.5)) * 0.28, -0.26, 0.26);
      const lookPitch = THREE.MathUtils.clamp((toHand.y - 0.05) * 0.16, -0.16, 0.18);
      T[BONE_IDX.HEAD].rot.y += lookYaw;
      T[BONE_IDX.HEAD].rot.z += lookPitch;
    }

    // ---------------- 特殊状态机姿态与专属表情 ----------------
    if (catState.mode === "fever") {
      this._applySkeletalCatLoaf(T, 0.85, time);
      const purr = Math.sin(time * 22) * 0.025;
      T[BONE_IDX.HEAD].rot.z += 0.16 + purr;
      T[BONE_IDX.HEAD].rot.x += Math.sin(time * 8) * 0.12;
      T[BONE_IDX.EAR_L].rot.set(-0.14, 0, 0.05);
      T[BONE_IDX.EAR_R].rot.set(0.14, 0, 0.05);
      T[BONE_IDX.TAIL_BASE].rot.set(0, Math.sin(time * 10) * 0.35, -0.18);
      // 极乐吸猫表情：弯弯眯眼笑 ^ω^ + 浓浓粉红腮红！
      E.lidTop = 0.28;
      E.lidBottom = 0.68;
      E.lidTilt = -0.12;
      E.blush = 0.92;
      E.emote = "💖";
      return;
    }

    if (catState.mode === "cpu_error") {
      const j = Math.sin(time * 48) * 0.035;
      T[BONE_IDX.ROOT].pos.y = -0.05;
      T[BONE_IDX.HEAD].rot.set(0.24 + j, 0.18, -0.14 - j);
      T[BONE_IDX.EAR_L].rot.set(-0.58, 0, 0.32);
      T[BONE_IDX.EAR_R].rot.set(0.58, 0, 0.32);
      T[BONE_IDX.TAIL_BASE].rot.set(0, j * 3, 0.25);
      E.lidTop = 0.08;
      E.shock = 0.85;
      E.emote = "⚡";
      return;
    }

    if (catState.mode === "belly_trap") {
      T[BONE_IDX.ROOT].rot.x = Math.PI * 0.76;
      T[BONE_IDX.ROOT].pos.y = -0.08;
      T[BONE_IDX.HEAD].rot.set(-0.28, 0.22, 0.12);
      T[BONE_IDX.FRONT_LEG_R].rot.set(0.2, 0, -0.45 + Math.sin(time * 7) * 0.20);
      T[BONE_IDX.FRONT_LEG_L].rot.set(-0.2, 0, -0.45 + Math.cos(time * 7) * 0.20);
      T[BONE_IDX.HIND_LEG_R].rot.set(0.18, 0, 0.35 + Math.cos(time * 6) * 0.16);
      T[BONE_IDX.HIND_LEG_L].rot.set(-0.18, 0, 0.35 + Math.sin(time * 6) * 0.16);
      // 装无辜大眼 + 微脸红钓鱼执法
      E.lidTop = 0.0;
      E.blush = 0.55;
      E.emote = "✨";
      return;
    }

    if (catState.sprayFreezeTimer > 0) {
      this._applyHollowWaistArch(T, 1.0);
      T[BONE_IDX.EAR_L].rot.set(-0.85, -0.2, 0.45);
      T[BONE_IDX.EAR_R].rot.set(0.85, 0.2, 0.45);
      T[BONE_IDX.TAIL_BASE].rot.set(0, 0, -0.26);
      T[BONE_IDX.TAIL_MID].rot.set(0, 0, -0.14);
      T[BONE_IDX.TAIL_BASE].scale.set(1.1, 1.22, 1.22);
      // 喷水吓傻：瞳孔地震缩小 + 炸毛怒气！
      E.lidTop = 0.0;
      E.shock = 1.0;
      E.lidTilt = 0.22;
      E.emote = "💦";
      return;
    }

    // 道具动画：吃猫粮低头咀嚼 / 湿纸巾前爪洗脸
    if (catState.eatTimer > 0) {
      const chew = Math.sin(time * 18) * 0.09;
      T[BONE_IDX.CHEST].rot.z -= 0.18;
      T[BONE_IDX.NECK].rot.z -= 0.42;
      T[BONE_IDX.HEAD].rot.z -= 0.26 + chew;
      // 干饭开心眯眼！
      E.lidTop = 0.34;
      E.lidBottom = 0.48;
      E.blush = 0.42;
      E.emote = "🐟";
    }

    if (catState.wipeTimer > 0) {
      const scrub = Math.sin(time * 22);
      T[BONE_IDX.FRONT_LEG_L].rot.set(0.32, -0.22, 1.22 + scrub * 0.28);
      T[BONE_IDX.HEAD].rot.y += Math.cos(time * 18) * 0.26;
      T[BONE_IDX.HEAD].rot.x += scrub * 0.12;
      T[BONE_IDX.EAR_L].rot.set(-0.55, 0, 0.26);
      T[BONE_IDX.EAR_R].rot.set(0.55, 0, 0.26);
      // 沾水难受眯眼嫌弃 >_<
      E.lidTop = 0.72;
      E.lidBottom = 0.28;
      E.lidTilt = 0.42;
      E.emote = "💦";
    }

    // 嘲讽状态：半眯死鱼眼斜视
    if (catState.tauntTimer > 0 && bb.activePart === "none") {
      E.lidTop = Math.max(E.lidTop, 0.52);
      E.lidTilt = -0.10;
      T[BONE_IDX.HEAD].rot.x += 0.20;
      E.emote = "😏";
    }

    // ---------------- 主威胁部位唯一仲裁：干净利落、绝不互相打架的真实猫科反应 ----------------
    const part = bb.activePart;
    const amt = part !== "none" ? I[part] : 0;
    if (part === "none" || amt < 0.02) return;

    if (part === "backTop") {
      // ① 摸背 -> 符合骨骼的真实猫饼伏地 + 嫌弃扁扁半眯眼 (￢_￢)
      this._applySkeletalCatLoaf(T, amt, time);
      E.lidTop = Math.max(E.lidTop, 0.54 * amt);
      E.lidTilt = 0.18 * amt;
      E.emote = "😑";
    } else if (part === "bellyUnder") {
      // ② 掏肚子 -> 真猫弓背收腰“A”起来 + 鄙视斜眼
      this._applyHollowWaistArch(T, amt);
      E.lidTop = Math.max(E.lidTop, 0.48 * amt);
      E.lidTilt = 0.28 * amt;
      E.emote = "💢";
    } else if (part === "waistSide") {
      // ③ 侧面戳腰 -> 顺滑猫科 C 形侧凹收腰（仅靠腰椎与腹底旋转微让，零拉扯穿模）
      const awayZ = -bb.handSideZ;
      T[BONE_IDX.SPINE_WAIST].pos.z += awayZ * 0.22 * amt;
      T[BONE_IDX.SPINE_WAIST].rot.y += awayZ * 0.30 * amt;
      T[BONE_IDX.BELLY_SOFT].pos.z += awayZ * 0.16 * amt;
      T[BONE_IDX.CHEST].rot.y -= awayZ * 0.20 * amt;
      T[BONE_IDX.SPINE_BACK].rot.y -= awayZ * 0.16 * amt;
      T[BONE_IDX.HEAD].rot.y += bb.handSideZ * 0.22 * amt;
      T[BONE_IDX.EAR_L].rot.set(-0.42 * amt, 0, 0.22 * amt);
      T[BONE_IDX.EAR_R].rot.set(0.42 * amt, 0, 0.22 * amt);
      E.lidTop = Math.max(E.lidTop, 0.48 * amt);
      E.lidTilt = 0.22 * amt;
      E.emote = "😑";
    } else if (part === "head" && catState.eatTimer <= 0) {
      // ④ 摸头 -> 低头角度均匀分散到全脊柱前段 (ROOT 下沉 + CHEST -10° + NECK -9° + HEAD -10°)，单关节温和旋转零折痕！
      const awayZ = -bb.handSideZ;
      T[BONE_IDX.ROOT].pos.y -= 0.11 * amt;
      T[BONE_IDX.CHEST].rot.z -= 0.17 * amt;
      T[BONE_IDX.NECK].rot.z -= 0.16 * amt;
      T[BONE_IDX.HEAD].rot.z -= 0.17 * amt;
      T[BONE_IDX.HEAD].rot.y += awayZ * 0.18 * amt;
      T[BONE_IDX.HEAD].rot.x += awayZ * 0.12 * amt;
      // 经典飞机耳轻压（只动耳尖，完整保留圆润后脑勺）
      T[BONE_IDX.EAR_L].rot.set(-0.46 * amt, -0.08 * amt, 0.24 * amt);
      T[BONE_IDX.EAR_R].rot.set(0.46 * amt, 0.08 * amt, 0.24 * amt);
      E.lidTop = Math.max(E.lidTop, 0.56 * amt);
      E.lidTilt = 0.48 * amt;
      E.emote = "💢";
    } else if (part === "frontPawL" && catState.wipeTimer <= 0) {
      // ⑤ 摸前左爪（靠镜头侧前爪）-> 纯肩关节利落向后收手藏胸口 + 低头盯手 + 凶巴巴斜眉！
      T[BONE_IDX.FRONT_LEG_L].rot.set(0.18 * amt, 0.15 * amt, -1.05 * amt);
      T[BONE_IDX.CHEST].pos.y += 0.04 * amt;
      T[BONE_IDX.CHEST].rot.x += 0.10 * amt;
      T[BONE_IDX.NECK].rot.z -= 0.16 * amt;
      T[BONE_IDX.HEAD].rot.z -= 0.14 * amt;
      T[BONE_IDX.EAR_L].rot.set(-0.52 * amt, 0, 0.26 * amt);
      T[BONE_IDX.EAR_R].rot.set(0.32 * amt, 0, 0.16 * amt);
      E.lidTop = Math.max(E.lidTop, 0.46 * amt);
      E.lidTilt = 0.46 * amt;
      E.emote = "💢";
    } else if (part === "frontPawR") {
      T[BONE_IDX.FRONT_LEG_R].rot.set(-0.18 * amt, -0.15 * amt, -1.05 * amt);
      T[BONE_IDX.CHEST].pos.y += 0.04 * amt;
      T[BONE_IDX.CHEST].rot.x -= 0.10 * amt;
      T[BONE_IDX.NECK].rot.z -= 0.14 * amt;
      T[BONE_IDX.EAR_R].rot.set(0.52 * amt, 0, 0.26 * amt);
      E.lidTop = Math.max(E.lidTop, 0.46 * amt);
      E.lidTilt = 0.44 * amt;
      E.emote = "💢";
    } else if (part === "hindPawL") {
      T[BONE_IDX.HIND_LEG_L].rot.set(0.16 * amt, -0.14 * amt, 0.96 * amt);
      T[BONE_IDX.SPINE_BACK].rot.x += 0.10 * amt;
      E.lidTop = Math.max(E.lidTop, 0.45 * amt);
      E.lidTilt = 0.36 * amt;
      E.emote = "💢";
    } else if (part === "hindPawR") {
      T[BONE_IDX.HIND_LEG_R].rot.set(-0.16 * amt, 0.14 * amt, 0.96 * amt);
      T[BONE_IDX.SPINE_BACK].rot.x -= 0.10 * amt;
      E.lidTop = Math.max(E.lidTop, 0.45 * amt);
      E.lidTilt = 0.36 * amt;
      E.emote = "💢";
    } else if (part === "tail") {
      // ⑥ 摸尾巴 -> 三段纯关节卷收贴身 + 警惕压耳回头瞄！
      const curlSide = bb.handLocal.z >= -0.15 ? -1 : 1;
      T[BONE_IDX.TAIL_BASE].rot.z = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_BASE].rot.z, 1.15, amt);
      T[BONE_IDX.TAIL_BASE].rot.y = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_BASE].rot.y, curlSide * 0.58, amt);
      T[BONE_IDX.TAIL_MID].rot.z = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_MID].rot.z, 0.78, amt);
      T[BONE_IDX.TAIL_MID].rot.y = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_MID].rot.y, curlSide * 0.62, amt);
      T[BONE_IDX.TAIL_TIP].rot.z = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_TIP].rot.z, 0.58, amt);
      T[BONE_IDX.TAIL_TIP].rot.y = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_TIP].rot.y, curlSide * 0.48, amt);
      T[BONE_IDX.HEAD].rot.y -= 0.22 * amt;
      T[BONE_IDX.EAR_L].rot.set(-0.52 * amt, 0, 0.28 * amt);
      T[BONE_IDX.EAR_R].rot.set(0.52 * amt, 0, 0.28 * amt);
      E.lidTop = Math.max(E.lidTop, 0.44 * amt);
      E.lidTilt = 0.42 * amt;
      E.emote = "💢";
    }
  }

  _applySkeletalCatLoaf(T, amt, time) {
    T[BONE_IDX.ROOT].pos.y -= 0.30 * amt;

    // 纯关节折腿揣手伏地（克制偏移避免网格拉扯）
    T[BONE_IDX.FRONT_LEG_R].pos.set(-0.04 * amt, 0.24 * amt, -0.04 * amt);
    T[BONE_IDX.FRONT_LEG_R].rot.set(-0.18 * amt, -0.22 * amt, -1.16 * amt);
    T[BONE_IDX.FRONT_LEG_L].pos.set(-0.04 * amt, 0.24 * amt, 0.04 * amt);
    T[BONE_IDX.FRONT_LEG_L].rot.set(0.18 * amt, 0.22 * amt, -1.16 * amt);

    T[BONE_IDX.HIND_LEG_R].pos.set(0.06 * amt, 0.23 * amt, 0.06 * amt);
    T[BONE_IDX.HIND_LEG_R].rot.set(0.24 * amt, 0.16 * amt, 1.12 * amt);
    T[BONE_IDX.HIND_LEG_L].pos.set(0.06 * amt, 0.23 * amt, -0.06 * amt);
    T[BONE_IDX.HIND_LEG_L].rot.set(-0.24 * amt, -0.16 * amt, 1.12 * amt);

    T[BONE_IDX.SPINE_WAIST].scale.set(1 + 0.05 * amt, 1 - 0.06 * amt, 1 + 0.12 * amt);
    T[BONE_IDX.SPINE_BACK].scale.set(1, 1 - 0.05 * amt, 1 + 0.12 * amt);
    T[BONE_IDX.BELLY_SOFT].pos.y += 0.05 * amt;
    T[BONE_IDX.BELLY_SOFT].scale.set(1 + 0.06 * amt, 1 - 0.14 * amt, 1 + 0.22 * amt);

    // 颈部自然微低，圆头 100% 保持原球比例不压扁！
    T[BONE_IDX.NECK].rot.z -= 0.18 * amt;
    T[BONE_IDX.HEAD].rot.z += 0.15 * amt;
    T[BONE_IDX.HEAD].scale.set(1, 1, 1);

    T[BONE_IDX.EAR_L].rot.set(-0.48 * amt, 0, 0.24 * amt);
    T[BONE_IDX.EAR_R].rot.set(0.48 * amt, 0, 0.24 * amt);

    T[BONE_IDX.TAIL_BASE].rot.z = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_BASE].rot.z, 1.02, amt);
    T[BONE_IDX.TAIL_BASE].rot.y = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_BASE].rot.y, -0.56 + Math.sin(time * 2.5) * 0.07, amt);
    T[BONE_IDX.TAIL_MID].rot.z = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_MID].rot.z, 0.56, amt);
    T[BONE_IDX.TAIL_MID].rot.y = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_MID].rot.y, -0.58, amt);
    T[BONE_IDX.TAIL_TIP].rot.y = THREE.MathUtils.lerp(T[BONE_IDX.TAIL_TIP].rot.y, -0.48, amt);
  }

  _applyHollowWaistArch(T, amt) {
    // 符合真实猫科脊柱曲率的万圣节弓背收腰，绝不拉扯肩膀折痕
    T[BONE_IDX.SPINE_WAIST].pos.y += 0.38 * amt;
    T[BONE_IDX.BELLY_SOFT].pos.y += 0.24 * amt;
    T[BONE_IDX.BELLY_SOFT].scale.set(1, 1 - 0.24 * amt, 1 - 0.14 * amt);

    T[BONE_IDX.CHEST].pos.set(-0.04 * amt, -0.20 * amt, 0);
    T[BONE_IDX.CHEST].rot.z -= 0.34 * amt;
    T[BONE_IDX.NECK].rot.z += 0.24 * amt;
    T[BONE_IDX.HEAD].rot.z += 0.12 * amt;
    T[BONE_IDX.HEAD].scale.set(1, 1, 1);

    T[BONE_IDX.SPINE_BACK].pos.set(0.05 * amt, 0.10 * amt, 0);
    T[BONE_IDX.SPINE_BACK].rot.z += 0.34 * amt;

    T[BONE_IDX.FRONT_LEG_R].pos.y -= 0.14 * amt;
    T[BONE_IDX.FRONT_LEG_R].rot.z += 0.28 * amt;
    T[BONE_IDX.FRONT_LEG_L].pos.y -= 0.14 * amt;
    T[BONE_IDX.FRONT_LEG_L].rot.z += 0.28 * amt;

    T[BONE_IDX.HIND_LEG_R].pos.y -= 0.14 * amt;
    T[BONE_IDX.HIND_LEG_R].rot.z -= 0.28 * amt;
    T[BONE_IDX.HIND_LEG_L].pos.y -= 0.14 * amt;
    T[BONE_IDX.HIND_LEG_L].rot.z -= 0.28 * amt;

    T[BONE_IDX.EAR_L].rot.set(-0.46 * amt, 0, 0.24 * amt);
    T[BONE_IDX.EAR_R].rot.set(0.46 * amt, 0, 0.24 * amt);
    T[BONE_IDX.TAIL_BASE].rot.z -= 0.20 * amt;
  }

  applyStartleImpulse(boneIdx, rotKickZ = 0.22, posKickY = 0.05) {
    if (this.velocity[boneIdx]) {
      this.velocity[boneIdx].rot.z += rotKickZ;
      this.velocity[boneIdx].pos.y += posKickY;
    }
  }

  stepAndApplyToBones(fixedDt, bones, restLocalPos, speedMul = 1.0, hardened = false) {
    const k = (hardened ? 340 : 195) * speedMul;
    const damp = hardened ? 34 : 24.5;
    const dampFactor = Math.exp(-damp * fixedDt);

    for (let i = 0; i < 16; i++) {
      const t = this.targets[i];
      const c = this.current[i];
      const v = this.velocity[i];

      v.pos.x = (v.pos.x + (t.pos.x - c.pos.x) * k * fixedDt) * dampFactor;
      v.pos.y = (v.pos.y + (t.pos.y - c.pos.y) * k * fixedDt) * dampFactor;
      v.pos.z = (v.pos.z + (t.pos.z - c.pos.z) * k * fixedDt) * dampFactor;
      c.pos.addScaledVector(v.pos, fixedDt);

      const kRot = i >= BONE_IDX.TAIL_BASE ? k * 1.35 : k;
      v.rot.x = (v.rot.x + (t.rot.x - c.rot.x) * kRot * fixedDt) * dampFactor;
      v.rot.y = (v.rot.y + (t.rot.y - c.rot.y) * kRot * fixedDt) * dampFactor;
      v.rot.z = (v.rot.z + (t.rot.z - c.rot.z) * kRot * fixedDt) * dampFactor;
      c.rot.addScaledVector(v.rot, fixedDt);

      const sLerp = 1 - Math.exp(-16 * fixedDt);
      c.scale.lerp(t.scale, sLerp);

      const b = bones[i];
      const rest = restLocalPos[i];
      b.position.set(rest.x + c.pos.x, rest.y + c.pos.y, rest.z + c.pos.z);
      b.rotation.set(c.rot.x, c.rot.y, c.rot.z);
      b.scale.copy(c.scale);
    }

    // 平滑推进实时表情参数（眨眼反应快、情绪切换顺滑自然）
    const eLerp = 1 - Math.exp(-18 * fixedDt);
    this.exprCurrent.lidTop = THREE.MathUtils.lerp(this.exprCurrent.lidTop, this.exprTarget.lidTop, eLerp);
    this.exprCurrent.lidBottom = THREE.MathUtils.lerp(this.exprCurrent.lidBottom, this.exprTarget.lidBottom, eLerp);
    this.exprCurrent.lidTilt = THREE.MathUtils.lerp(this.exprCurrent.lidTilt, this.exprTarget.lidTilt, eLerp);
    this.exprCurrent.blush = THREE.MathUtils.lerp(this.exprCurrent.blush, this.exprTarget.blush, eLerp);
    this.exprCurrent.shock = THREE.MathUtils.lerp(this.exprCurrent.shock, this.exprTarget.shock, eLerp);
    this.exprCurrent.emote = this.exprTarget.emote;
  }
}
