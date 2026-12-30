import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { LEVELS, TAUNT_LINES } from "./levels.js";
import { SoundEngine } from "./audio.js";
import { LiquidCat } from "./cat.js";
import { PlayerHand } from "./hand.js";
import { SceneWorld } from "./props.js";

const canvas = document.getElementById("game-canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.32;
pmremGenerator.dispose();

const camera = new THREE.PerspectiveCamera(
  40,
  window.innerWidth / window.innerHeight,
  0.1,
  45
);
const CAMERA_REST_POS = new THREE.Vector3(0, 2.28, 6.55);
const CAMERA_LOOK_TARGET = new THREE.Vector3(0, 0.88, 0);
camera.position.copy(CAMERA_REST_POS);
camera.lookAt(CAMERA_LOOK_TARGET);

const juice = {
  trauma: 0,
  shakeTime: 0,
  hitStopUntilMs: 0,
  addTrauma(amount) {
    this.trauma = Math.min(1.0, this.trauma + Math.max(0, amount));
  },
  triggerHitStop(durationSec = 0.065) {
    const nowMs = performance.now();
    this.hitStopUntilMs = Math.max(this.hitStopUntilMs, nowMs + durationSec * 1000);
  },
  updateCameraShake(realDt) {
    if (this.trauma <= 0.0001) {
      this.trauma = 0;
      camera.position.copy(CAMERA_REST_POS);
      camera.lookAt(CAMERA_LOOK_TARGET);
      return;
    }
    this.trauma = Math.max(0, this.trauma - 1.55 * realDt);
    const shake = this.trauma * this.trauma;
    this.shakeTime += realDt * 32.0;
    camera.position.set(
      CAMERA_REST_POS.x + Math.sin(this.shakeTime * 1.7) * 0.14 * shake,
      CAMERA_REST_POS.y + Math.sin(this.shakeTime * 2.3) * 0.1 * shake,
      CAMERA_REST_POS.z
    );
    camera.lookAt(
      CAMERA_LOOK_TARGET.x + Math.sin(this.shakeTime * 1.3) * 0.05 * shake,
      CAMERA_LOOK_TARGET.y,
      CAMERA_LOOK_TARGET.z
    );
  }
};

const sound = new SoundEngine();
const world = new SceneWorld(scene);
const cat = new LiquidCat(scene);
const hand = new PlayerHand(scene);

const ui = {
  levelTitle: document.getElementById("level-title"),
  levelTabs: document.getElementById("level-tabs"),
  timerValue: document.getElementById("timer-value"),
  bpFill: document.getElementById("bp-fill"),
  aggroFill: document.getElementById("aggro-fill"),
  kernelChip: document.getElementById("kernel-chip"),
  kernelDot: document.getElementById("kernel-dot"),
  kernelState: document.getElementById("kernel-state"),
  tipToggleBtn: document.getElementById("tip-toggle-btn"),
  soundBtn: document.getElementById("sound-btn"),
  resetBtn: document.getElementById("reset-btn"),
  floatingRoot: document.getElementById("cat-floating-ui"),
  errorPopup: document.getElementById("error-popup"),
  errorCode: document.getElementById("error-code"),
  tauntBubble: document.getElementById("taunt-bubble"),
  emotePop: document.getElementById("emote-pop"),
  evadeBadge: document.getElementById("evade-badge"),
  feverBanner: document.getElementById("fever-banner"),
  feverBarFill: document.getElementById("fever-bar-fill"),
  feverSub: document.getElementById("fever-sub"),
  missionTip: document.getElementById("mission-tip"),
  scratchOverlay: document.getElementById("scratch-overlay"),
  resultModal: document.getElementById("result-modal"),
  resultBadge: document.getElementById("result-badge"),
  resultTitle: document.getElementById("result-title"),
  resultDesc: document.getElementById("result-desc"),
  resultStats: document.getElementById("result-stats"),
  modalRetryBtn: document.getElementById("modal-retry-btn"),
  modalNextBtn: document.getElementById("modal-next-btn"),
  propBtns: {
    kibble: document.getElementById("prop-kibble"),
    wipe: document.getElementById("prop-wipe"),
    spray: document.getElementById("prop-spray"),
    tape: document.getElementById("prop-tape")
  },
  propCounts: {
    kibble: document.getElementById("cnt-kibble"),
    wipe: document.getElementById("cnt-wipe"),
    spray: document.getElementById("cnt-spray"),
    tape: document.getElementById("cnt-tape")
  }
};

// Event-driven HUD 缓存（game-ui-ux Pattern #5：仅在数值实际变化时更新 DOM，消除 60fps 冗余重排）
const hudCache = {
  timerText: "",
  timerDanger: false,
  bpPct: -1,
  aggroPct: -1,
  kernelText: "",
  kernelVisible: false,
  emoteText: ""
};

let currentLevelIdx = 0;
let levelCfg = LEVELS[0];

const game = {
  timeLeft: 35,
  bloodPressure: 0,
  aggro: 0,
  missedCount: 0,
  tauntCount: 0,
  propsUsed: 0,
  inventory: { kibble: 3, wipe: 2, spray: 2, tape: 1 },
  feverProgress: 0,
  isPointerDown: false,
  tauntBubbleTimer: 0,
  idleMockCooldown: 5.5,
  bellyTrapCooldown: 9.0,
  purrSfxCooldown: 0
};

const catState = {
  mode: "evade",
  evadeSpeed: 1.0,
  singleKibbleVulnerable: true,
  canBellyTrap: false,
  canShadowSlide: false,
  eatTimer: 0,
  wipeTimer: 0,
  sprayFreezeTimer: 0,
  errorTimer: 0,
  bellyTrapTimer: 0,
  tauntTimer: 0,
  tapeTrapped: false,
  tapeTimer: 0,
  tapeX: 0
};

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function showTaunt(text, duration = 2.0) {
  ui.tauntBubble.textContent = text;
  ui.tauntBubble.classList.remove("hidden");
  ui.tauntBubble.style.animation = "none";
  void ui.tauntBubble.offsetWidth;
  ui.tauntBubble.style.animation = "";
  game.tauntBubbleTimer = duration;
  game.tauntCount += 1;
}

function loadLevel(idx) {
  currentLevelIdx = idx;
  levelCfg = LEVELS[idx];

  document.querySelectorAll(".lvl-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.level) === idx);
  });

  ui.levelTitle.textContent = levelCfg.name;
  ui.missionTip.innerHTML = levelCfg.tip;
  ui.resultModal.classList.add("hidden");
  ui.feverBanner.classList.add("hidden");
  ui.errorPopup.classList.add("hidden");
  ui.tauntBubble.classList.add("hidden");

  game.timeLeft = levelCfg.duration;
  game.bloodPressure = 0;
  game.aggro = 0;
  game.missedCount = 0;
  game.tauntCount = 0;
  game.propsUsed = 0;
  game.feverProgress = 0;
  game.inventory = { ...levelCfg.props };
  game.tauntBubbleTimer = 0;
  game.idleMockCooldown = 5.5;
  game.bellyTrapCooldown = 8.5;

  catState.mode = "evade";
  catState.evadeSpeed = levelCfg.evadeSpeed;
  catState.singleKibbleVulnerable = levelCfg.singleKibbleVulnerable;
  catState.canBellyTrap = levelCfg.canBellyTrap;
  catState.canShadowSlide = levelCfg.canShadowSlide;
  catState.eatTimer = 0;
  catState.wipeTimer = 0;
  catState.sprayFreezeTimer = 0;
  catState.errorTimer = 0;
  catState.bellyTrapTimer = 0;
  catState.tauntTimer = 0;
  catState.tapeTrapped = false;
  catState.tapeTimer = 0;
  catState.tapeX = 0;

  cat.baseX = 0;
  cat.baseXVel = 0;
  cat.setSkin(levelCfg.skin);
  world.clearKibbles();
  world.setTapeState(false);

  syncPropUI();
  syncHudUI();
}

function syncPropUI() {
  Object.keys(ui.propBtns).forEach((key) => {
    const cnt = game.inventory[key];
    ui.propCounts[key].textContent = levelCfg.sandbox ? "∞" : `×${cnt}`;
    ui.propBtns[key].disabled = !levelCfg.sandbox && cnt <= 0;
  });

  ui.propBtns.kibble.classList.toggle("active-effect", catState.eatTimer > 0);
  ui.propBtns.wipe.classList.toggle("active-effect", catState.wipeTimer > 0);
  ui.propBtns.spray.classList.toggle("active-effect", catState.sprayFreezeTimer > 0);
  ui.propBtns.tape.classList.toggle("active-effect", catState.tapeTrapped);
}

function syncHudUI() {
  const timerText = levelCfg.sandbox ? "∞ 沙盒" : `${Math.max(0, game.timeLeft).toFixed(1)}s`;
  const danger = !levelCfg.sandbox && game.timeLeft <= 8.0;

  if (timerText !== hudCache.timerText) {
    hudCache.timerText = timerText;
    ui.timerValue.textContent = timerText;
  }
  if (danger !== hudCache.timerDanger) {
    hudCache.timerDanger = danger;
    ui.timerValue.classList.toggle("danger", danger);
  }

  const bpPct = Math.round(Math.min(100, game.bloodPressure));
  if (bpPct !== hudCache.bpPct) {
    hudCache.bpPct = bpPct;
    ui.bpFill.style.width = `${bpPct}%`;
  }

  const aggroPct = Math.round(Math.min(100, game.aggro));
  if (aggroPct !== hudCache.aggroPct) {
    hudCache.aggroPct = aggroPct;
    ui.aggroFill.style.width = `${aggroPct}%`;
  }

  // 仅当有活跃 CatOS 进程或异常状态时展示顶部芯片，平时保持画面干净极简
  let kVisible = false;
  let kText = "";
  let kStun = false;
  if (catState.mode === "cpu_error") {
    kVisible = true;
    kStun = true;
    kText = "KERNEL PANIC // 死机破绽中!";
  } else if (catState.sprayFreezeTimer > 0) {
    kVisible = true;
    kStun = true;
    kText = "hydro_freeze.exe // 炸毛定格!";
  } else if (catState.mode === "fever") {
    kVisible = true;
    kText = "purr_engine.exe // 呼噜过载 💖";
  } else if (catState.eatTimer > 0) {
    kVisible = true;
    kText = "eat_food.exe // 低头干饭中";
  } else if (catState.wipeTimer > 0) {
    kVisible = true;
    kText = "whisker_loop.exe // 疯狂搓脸中";
  } else if (catState.tapeTrapped) {
    kVisible = true;
    kText = "circle_trap.exe // 红圈禁锢中";
  }

  if (kVisible !== hudCache.kernelVisible || kText !== hudCache.kernelText) {
    hudCache.kernelVisible = kVisible;
    hudCache.kernelText = kText;
    ui.kernelChip.classList.toggle("hidden", !kVisible);
    ui.kernelDot.classList.toggle("stunned", kStun);
    ui.kernelState.textContent = kText;
  }
}

function triggerCpuDeadlock(errorMsg) {
  catState.mode = "cpu_error";
  catState.errorTimer = 3.8;
  catState.eatTimer = 0;
  catState.wipeTimer = 0;
  catState.sprayFreezeTimer = 0;
  catState.bellyTrapTimer = 0;

  ui.tauntBubble.classList.add("hidden");
  ui.errorCode.textContent = errorMsg;
  ui.errorPopup.classList.remove("hidden");

  sound.playErrorGlitch();
  juice.addTrauma(0.52);
  juice.triggerHitStop(0.075);
  world.spawnGlitchSparks(cat.group.position);
  syncPropUI();
  syncHudUI();
}

function useProp(type) {
  sound.unlock();
  if (catState.mode === "fever" || catState.mode === "ended") return;
  if (!levelCfg.sandbox && game.inventory[type] <= 0) return;

  if (!levelCfg.sandbox) {
    game.inventory[type] -= 1;
  }
  game.propsUsed += 1;
  sound.playProp(type);

  if (catState.mode === "belly_trap") {
    catState.mode = "evade";
    catState.bellyTrapTimer = 0;
  }

  if (type === "kibble") {
    world.spawnKibble(cat.getMouthWorldPos());
    if (catState.wipeTimer > 0) {
      triggerCpuDeadlock("FATAL: mouth_vs_whisker_deadlock (想干饭又想擦嘴!)");
      return;
    }
    if (catState.sprayFreezeTimer > 0) {
      triggerCpuDeadlock("FATAL: eat_while_hardened_crash (炸毛雕像卡嗓子Bug!)");
      return;
    }
    catState.eatTimer = 3.6;
    showTaunt(
      catState.singleKibbleVulnerable
        ? "喵呜嚼嚼嚼…（低头干饭，无法向上收腰躲避了！）"
        : "嚼嚼嚼…（奶牛猫双核驱动，单靠猫粮休想摸我！）",
      2.3
    );
  } else if (type === "wipe") {
    const headAnchor = cat.getHeadScreenAnchor();
    world.triggerWipeEffect(headAnchor);
    if (catState.eatTimer > 0) {
      triggerCpuDeadlock("FATAL: whisker_vs_eat_deadlock (擦胡须与干饭抢占死锁!)");
      return;
    }
    if (catState.sprayFreezeTimer > 0) {
      triggerCpuDeadlock("FATAL: wet_fur_clean_overflow (全身炸毛不知先舔哪!)");
      return;
    }
    catState.wipeTimer = 3.5;
    showTaunt("呸呸呸！胡须沾湿了！疯狂抬爪洗脸死循环 >_<", 2.4);
  } else if (type === "spray") {
    world.spawnSprayMist(cat.group.position);
    game.aggro += 56;

    if (game.aggro >= 100) {
      game.aggro = 25;
      catState.sprayFreezeTimer = 0;
      triggerScratchPenalty();
      syncPropUI();
      syncHudUI();
      return;
    }

    if (catState.wipeTimer > 0) {
      triggerCpuDeadlock("FATAL: hydro_whisker_shortcircuit (水雾导致胡须传感器短路!)");
      return;
    }
    if (catState.eatTimer > 0) {
      triggerCpuDeadlock("FATAL: wet_kibble_exception (干饭途中被喷成炸毛雕像!)");
      return;
    }

    catState.sprayFreezeTimer = 2.4;
    showTaunt("⊙Д⊙ 喵嗷！！炸毛弓背定格！(无法再伏地变猫饼了!)", 2.2);
  } else if (type === "tape") {
    catState.tapeTrapped = true;
    catState.tapeTimer = 10.0;
    catState.tapeX = 0;
    world.setTapeState(true, 0);
    showTaunt("⭕ 发现红圈！底层代码强制入圈坐好！(走位已锁死)", 2.5);
  }

  syncPropUI();
  syncHudUI();
}

function triggerScratchPenalty() {
  sound.playCounterScratch();
  juice.addTrauma(0.75);
  juice.triggerHitStop(0.09);
  hand.triggerRecoil();
  if (!levelCfg.sandbox) {
    game.timeLeft = Math.max(0, game.timeLeft - 4.0);
  }
  game.bloodPressure = Math.min(100, game.bloodPressure + 25);

  ui.scratchOverlay.classList.remove("hidden");
  ui.scratchOverlay.style.animation = "none";
  void ui.scratchOverlay.offsetWidth;
  ui.scratchOverlay.style.animation = "";
  setTimeout(() => {
    ui.scratchOverlay.classList.add("hidden");
  }, 1450);

  showTaunt("😾 让你一直喷水！！吃我一记猫爪糊脸！(-4.0s)", 2.4);
}

function startFeverTime() {
  catState.mode = "fever";
  catState.errorTimer = 0;
  catState.sprayFreezeTimer = 0;
  catState.eatTimer = 0;
  catState.wipeTimer = 0;
  game.feverProgress = 26;

  ui.errorPopup.classList.add("hidden");
  ui.tauntBubble.classList.add("hidden");
  ui.evadeBadge.classList.add("hidden");
  ui.feverBanner.classList.remove("hidden");
  updateFeverUI();

  sound.playPurrTick(1.2);
  juice.addTrauma(0.42);
  juice.triggerHitStop(0.07);
  world.spawnLoveBurst(cat.group.position.clone().add(new THREE.Vector3(0, 1.0, 0)), 14);
  syncPropUI();
  syncHudUI();
}

function updateFeverUI() {
  const pct = Math.min(100, Math.round(game.feverProgress));
  ui.feverBarFill.style.width = `${pct}%`;
  ui.feverSub.textContent = `呼噜呼噜爽度: ${pct}%（来回顺毛抚摸这只毛绒小猫！）`;
}

function finishGame(victory) {
  if (levelCfg.sandbox) {
    sound.playVictory();
    world.spawnLoveBurst(cat.group.position.clone().add(new THREE.Vector3(0, 1.1, 0)), 24);
    ui.feverBanner.classList.add("hidden");
    catState.mode = "evade";
    showTaunt("^ω^ 呼噜呼噜~ 被摸爽了！满血复活继续躲你！", 2.5);
    syncHudUI();
    return;
  }

  catState.mode = "ended";
  ui.feverBanner.classList.add("hidden");
  ui.errorPopup.classList.add("hidden");

  if (victory) {
    sound.playVictory();
    ui.resultBadge.textContent = "VICTORY // 底层代码破防成功";
    ui.resultTitle.textContent = `成功狂撸【${levelCfg.name}】！！`;
    ui.resultDesc.textContent = "任它怎么缩爪低头收腰变猫饼，也逃不出人类对底层代码的精准拿捏！";
  } else {
    sound.playTaunt();
    ui.resultBadge.textContent = "404 TOUCH NOT FOUND // 溜走了";
    ui.resultTitle.textContent = "时间到！你摸了一整局空气…";
    ui.resultDesc.textContent = "小猫嫌弃地甩了甩尾巴。试试组合道具卡死它的底层代码再下手！";
  }

  ui.resultStats.innerHTML = `
    <div class="stat-item"><div class="val">${game.missedCount} 次</div><div class="lbl">扑空摸到空气</div></div>
    <div class="stat-item"><div class="val">${game.tauntCount} 次</div><div class="lbl">遭受猫咪精神嘲讽</div></div>
    <div class="stat-item"><div class="val">${Math.round(game.bloodPressure)}%</div><div class="lbl">铲屎官峰值血压</div></div>
    <div class="stat-item"><div class="val">${game.propsUsed} 个</div><div class="lbl">注入底层代码道具</div></div>
  `;

  const hasNext = currentLevelIdx < 2;
  ui.modalNextBtn.textContent = hasNext ? "挑战下一只 →" : "进入自由沙盒 →";
  ui.resultModal.classList.remove("hidden");
  ui.modalNextBtn.focus(); // game-ui-ux: 打开模态框自动聚焦主操作按钮
}

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const interactPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.2);
const hitPoint = new THREE.Vector3();

function updatePointerFromEvent(clientX, clientY) {
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  if (raycaster.ray.intersectPlane(interactPlane, hitPoint)) {
    hand.setPointerWorld(hitPoint.x, hitPoint.y, catState.mode === "fever");
  }
}

function handlePounceAttempt() {
  sound.unlock();
  if (catState.mode === "ended") return;

  if (catState.mode === "fever") {
    game.feverProgress = Math.min(100, game.feverProgress + 14);
    cat.applyKneadImpulse((Math.random() - 0.5) * 2.0, -1.0);
    sound.playPurrTick(1.3);
    world.spawnLoveBurst(hand.pos, 5);
    updateFeverUI();
    if (game.feverProgress >= 100) {
      finishGame(true);
    }
    return;
  }

  hand.triggerPounce();
  const res = cat.checkTouchResult(hand.intentPos, hand.approach, catState);

  if (res.hit) {
    startFeverTime();
    return;
  }

  if (res.trapTriggered) {
    catState.mode = "evade";
    catState.bellyTrapTimer = 0;
    sound.playCounterScratch();
    juice.addTrauma(0.68);
    juice.triggerHitStop(0.085);
    hand.triggerRecoil();
    if (!levelCfg.sandbox) {
      game.timeLeft = Math.max(0, game.timeLeft - 3.0);
    }
    game.bloodPressure = Math.min(100, game.bloodPressure + 24);
    showTaunt(pickRandom(TAUNT_LINES.bellyTrapSpring), 2.4);
    syncHudUI();
    return;
  }

  game.missedCount += 1;
  game.bloodPressure = Math.min(100, game.bloodPressure + 14);
  catState.tauntTimer = 1.9;
  sound.playTaunt();
  juice.addTrauma(0.18);

  const pool = TAUNT_LINES[res.dodgeType] || TAUNT_LINES.archA;
  showTaunt(pickRandom(pool), 2.0);
  cat.applyKneadImpulse(0, res.dodgeType === "archA" ? 1.2 : -1.0);
  syncHudUI();
}

window.addEventListener("pointermove", (e) => {
  updatePointerFromEvent(e.clientX, e.clientY);
});

canvas.addEventListener("pointerdown", (e) => {
  game.isPointerDown = true;
  updatePointerFromEvent(e.clientX, e.clientY);
  handlePounceAttempt();
});

window.addEventListener("pointerup", () => {
  game.isPointerDown = false;
});

Object.entries(ui.propBtns).forEach(([type, btn]) => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    useProp(type);
  });
});

window.addEventListener("keydown", (e) => {
  if (e.key === "1") useProp("kibble");
  else if (e.key === "2") useProp("wipe");
  else if (e.key === "3") useProp("spray");
  else if (e.key === "4") useProp("tape");
  else if (e.key === "r" || e.key === "R") loadLevel(currentLevelIdx);
});

ui.levelTabs.addEventListener("click", (e) => {
  const btn = e.target.closest(".lvl-btn");
  if (!btn) return;
  sound.unlock();
  loadLevel(Number(btn.dataset.level));
});

ui.tipToggleBtn.addEventListener("click", () => {
  const hidden = ui.missionTip.classList.toggle("hidden");
  ui.tipToggleBtn.classList.toggle("active", !hidden);
});

ui.soundBtn.addEventListener("click", () => {
  const on = sound.toggle();
  ui.soundBtn.textContent = on ? "🔊" : "🔇";
});

ui.resetBtn.addEventListener("click", () => {
  sound.unlock();
  loadLevel(currentLevelIdx);
});

ui.modalRetryBtn.addEventListener("click", () => {
  loadLevel(currentLevelIdx);
});

ui.modalNextBtn.addEventListener("click", () => {
  const nextIdx = currentLevelIdx < 2 ? currentLevelIdx + 1 : 3;
  loadLevel(nextIdx);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
const headScreenVec = new THREE.Vector3();
let prevDominantPose = "none";

loadLevel(0);

function animate() {
  requestAnimationFrame(animate);
  const realDt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  juice.updateCameraShake(realDt);
  const inHitStop = performance.now() < juice.hitStopUntilMs;
  const dt = inHitStop ? realDt * 0.05 : realDt;

  if (catState.mode !== "ended" && catState.mode !== "fever") {
    if (!levelCfg.sandbox) {
      game.timeLeft -= dt;
      if (game.timeLeft <= 0) {
        game.timeLeft = 0;
        syncHudUI();
        finishGame(false);
      }
    }

    game.aggro = Math.max(0, game.aggro - dt * 7.5);

    if (catState.eatTimer > 0) {
      catState.eatTimer = Math.max(0, catState.eatTimer - dt);
      if (catState.eatTimer === 0) syncPropUI();
    }
    if (catState.wipeTimer > 0) {
      catState.wipeTimer = Math.max(0, catState.wipeTimer - dt);
      if (catState.wipeTimer === 0) syncPropUI();
    }
    if (catState.sprayFreezeTimer > 0) {
      catState.sprayFreezeTimer = Math.max(0, catState.sprayFreezeTimer - dt);
      if (catState.sprayFreezeTimer === 0) syncPropUI();
    }
    if (catState.tapeTrapped) {
      catState.tapeTimer -= dt;
      if (catState.tapeTimer <= 0) {
        catState.tapeTrapped = false;
        world.setTapeState(false);
        syncPropUI();
      }
    }
    if (catState.tauntTimer > 0) {
      catState.tauntTimer = Math.max(0, catState.tauntTimer - dt);
    }

    if (catState.mode === "cpu_error") {
      catState.errorTimer -= dt;
      if (catState.errorTimer <= 0) {
        catState.mode = "evade";
        ui.errorPopup.classList.add("hidden");
        showTaunt("重启成功 CatOS Rebooted！好险差点被你摸到~", 2.0);
      }
    }

    if (
      catState.canBellyTrap &&
      catState.mode === "evade" &&
      catState.eatTimer <= 0 &&
      catState.wipeTimer <= 0 &&
      catState.sprayFreezeTimer <= 0
    ) {
      game.bellyTrapCooldown -= dt;
      if (game.bellyTrapCooldown <= 0) {
        game.bellyTrapCooldown = 11.0 + Math.random() * 4.0;
        catState.mode = "belly_trap";
        catState.bellyTrapTimer = 3.6;
        showTaunt(pickRandom(TAUNT_LINES.bellyTrapBait), 3.2);
      }
    } else if (catState.mode === "belly_trap") {
      catState.bellyTrapTimer -= dt;
      if (catState.bellyTrapTimer <= 0) {
        catState.mode = "evade";
        showTaunt("切，居然不上当，算你聪明 ￢_￢", 1.8);
      }
    }

    if (catState.mode === "evade") {
      game.idleMockCooldown -= dt;
      if (game.idleMockCooldown <= 0) {
        game.idleMockCooldown = 6.5 + Math.random() * 3.5;
        catState.tauntTimer = 2.0;
        if (Math.random() < 0.45) {
          cat.triggerSpin();
          sound.playSpinOiia();
          showTaunt("OIIA OIIA~ 原地陀螺旋转嘲讽你~", 2.0);
        } else {
          showTaunt(pickRandom(TAUNT_LINES.idleMock), 2.0);
        }
      }
    }
  }

  // 先取当前骨骼碰撞球 -> 供手部防穿模四点外推 -> 再由猫咪基于玩家意图点更新骨骼姿态！
  const isFever = catState.mode === "fever";
  const catSpheres = cat.getCollisionSpheres();
  const handInfo = hand.update(dt, elapsed, isFever, catSpheres);
  cat.update(dt, handInfo, catState);
  world.update(dt, elapsed, catState.mode === "cpu_error", catState.eatTimer > 0);

  // 更新头顶漫画微表情与分部位反应胶囊
  const emote = cat.currentEmote;
  if (emote !== hudCache.emoteText) {
    hudCache.emoteText = emote;
    ui.emotePop.textContent = emote;
    ui.emotePop.classList.toggle("hidden", !emote);
  }

  if (catState.mode === "evade" && catState.sprayFreezeTimer <= 0) {
    const part = cat.activeReactionPart;
    const partBadges = {
      frontPawR: "🐾 缩手藏胸口",
      frontPawL: "🐾 缩手藏胸口",
      hindPawR: "🐾 缩后爪藏腹下",
      hindPawL: "🐾 缩后爪藏腹下",
      head: "🐱 低头躲摸头 + 飞机耳",
      tail: "🌀 尾巴自然卷收",
      bellyUnder: "▲ 弓背收腰躲手",
      waistSide: "✨ 侧身收起小蛮腰",
      backTop: "🥞 伏地揣手成猫饼"
    };

    if (part !== "none" && cat.activeReactionIntensity > 0.25) {
      ui.evadeBadge.textContent = partBadges[part] || "🐱 敏捷闪避";
      ui.evadeBadge.classList.remove("hidden");
      if (prevDominantPose !== part) {
        prevDominantPose = part;
        if (part === "bellyUnder" || part === "waistSide") {
          sound.playArchA();
        } else if (part === "backTop" || part === "head") {
          sound.playPancake();
        } else {
          sound.playProp("wipe");
        }
      }
    } else {
      ui.evadeBadge.classList.add("hidden");
      prevDominantPose = "none";
    }
  } else {
    ui.evadeBadge.classList.add("hidden");
  }

  if (isFever) {
    const moveSpeed = handInfo.delta.length() / Math.max(dt, 0.001);
    const rubGain = Math.min(58, moveSpeed * 7.2) * dt + (game.isPointerDown ? 22 * dt : 6 * dt);
    if (moveSpeed > 0.35) {
      cat.applyKneadImpulse(handInfo.delta.x * 3.8, handInfo.delta.y * 3.8);
      game.purrSfxCooldown -= dt;
      if (game.purrSfxCooldown <= 0) {
        game.purrSfxCooldown = 0.095;
        sound.playPurrTick(Math.min(1.5, moveSpeed * 0.2));
        world.spawnLoveBurst(cat.group.position.clone().add(new THREE.Vector3(0, 0.85, 0)), 2);
      }
    }
    game.feverProgress = Math.min(100, game.feverProgress + rubGain);
    updateFeverUI();
    if (game.feverProgress >= 100) {
      finishGame(true);
    }
  }

  if (game.tauntBubbleTimer > 0) {
    game.tauntBubbleTimer -= dt;
    if (game.tauntBubbleTimer <= 0) {
      ui.tauntBubble.classList.add("hidden");
    }
  }

  cat.getHeadScreenAnchor(headScreenVec);
  headScreenVec.project(camera);
  const screenX = (headScreenVec.x * 0.5 + 0.5) * window.innerWidth;
  const screenY = (-headScreenVec.y * 0.5 + 0.5) * window.innerHeight;
  const safeHalfW = Math.min(185, window.innerWidth * 0.45);
  const minTopY = window.innerWidth <= 720 ? 220 : 165;
  ui.floatingRoot.style.left = `${THREE.MathUtils.clamp(screenX, safeHalfW, window.innerWidth - safeHalfW)}px`;
  ui.floatingRoot.style.top = `${THREE.MathUtils.clamp(screenY, minTopY, window.innerHeight - 190)}px`;

  syncHudUI();
  renderer.render(scene, camera);
}

animate();
