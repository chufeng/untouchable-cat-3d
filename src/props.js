import * as THREE from "three";

export class SceneWorld {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.kibbles = [];
    this.wipeMesh = null;
    this.wipeAnimTimer = 0;

    this._buildLighting();
    this._buildDesk();
    this._buildTapeRing();
    this._buildWipeMesh();
  }

  _buildLighting() {
    // 参照 threejs-materials-lighting：配合 RoomEnvironment 时压低半球光反射，主阴影光源突出温暖绒感
    const hemi = new THREE.HemisphereLight(0xfff7ed, 0xd8c3a8, 0.52);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffaf2, 2.15);
    dir.position.set(3.2, 6.2, 4.6);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 16;
    dir.shadow.camera.left = -4.2;
    dir.shadow.camera.right = 4.2;
    dir.shadow.camera.top = 4.2;
    dir.shadow.camera.bottom = -4.2;
    dir.shadow.bias = -0.0006;
    dir.shadow.normalBias = 0.02;
    this.scene.add(dir);

    // 柔和逆光勾勒猫咪耳朵与拱背的短绒毛银边 (Peach-Fuzz Rim Light)
    const rim = new THREE.DirectionalLight(0xffe4c4, 1.15);
    rim.position.set(-3.8, 3.6, -4.0);
    this.scene.add(rim);

    // 死机故障蓝红补光（遵守 game-feel WCAG <3Hz 安全频闪约束，降低高频爆闪）
    this.glitchLight = new THREE.PointLight(0x00e5ff, 0, 7);
    this.glitchLight.position.set(0, 2.2, 1.8);
    this.scene.add(this.glitchLight);
  }

  _buildDesk() {
    // 温暖原木大桌面
    const deskGeo = new THREE.CylinderGeometry(7.5, 7.5, 0.3, 48);
    const deskMat = new THREE.MeshStandardMaterial({
      color: 0xe7cba9,
      roughness: 0.72
    });
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.position.y = -0.15;
    desk.receiveShadow = true;
    this.scene.add(desk);

    // 中央奶油软垫
    const matGeo = new THREE.CylinderGeometry(2.65, 2.75, 0.04, 48);
    const matMat = new THREE.MeshStandardMaterial({
      color: 0xfff6ea,
      roughness: 0.85
    });
    const catMat = new THREE.Mesh(matGeo, matMat);
    catMat.position.y = 0.005;
    catMat.receiveShadow = true;
    this.scene.add(catMat);

    // 软垫缝线装饰圈
    const stitchGeo = new THREE.RingGeometry(2.42, 2.48, 48);
    stitchGeo.rotateX(-Math.PI * 0.5);
    const stitchMat = new THREE.MeshBasicMaterial({
      color: 0xe5ccb0,
      side: THREE.DoubleSide
    });
    const stitch = new THREE.Mesh(stitchGeo, stitchMat);
    stitch.position.y = 0.027;
    this.scene.add(stitch);
  }

  _buildTapeRing() {
    // 4号道具：红色电工胶带禁锢圈
    const geo = new THREE.RingGeometry(1.42, 1.58, 40);
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff2442,
      side: THREE.DoubleSide
    });
    this.tapeRing = new THREE.Mesh(geo, mat);
    this.tapeRing.position.y = 0.032;
    this.tapeRing.visible = false;
    this.scene.add(this.tapeRing);
  }

  _buildWipeMesh() {
    const geo = new THREE.PlaneGeometry(0.68, 0.52, 8, 8);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xdff6ff,
      roughness: 0.2,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide
    });
    this.wipeMesh = new THREE.Mesh(geo, mat);
    this.wipeMesh.visible = false;
    this.scene.add(this.wipeMesh);
  }

  setTapeState(active, x = 0) {
    this.tapeRing.visible = active;
    if (active) {
      this.tapeRing.position.x = x;
    }
  }

  // 1号道具：在猫咪嘴巴正前方投放冻干猫粮颗粒
  spawnKibble(mouthWorldPos) {
    this.clearKibbles();
    const geo = new THREE.DodecahedronGeometry(0.09, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xc97a3c,
      roughness: 0.55
    });
    const baseX = typeof mouthWorldPos === "number" ? mouthWorldPos - 1.15 : mouthWorldPos.x - 0.22;
    const baseZ = typeof mouthWorldPos === "number" ? 0.2 : mouthWorldPos.z + 0.18;
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(
        baseX + (Math.random() - 0.5) * 0.34,
        1.05 + i * 0.13,
        baseZ + (Math.random() - 0.5) * 0.3
      );
      m.castShadow = true;
      this.scene.add(m);
      this.kibbles.push({
        mesh: m,
        vy: -1.5,
        landed: false
      });
    }
  }

  clearKibbles() {
    this.kibbles.forEach((k) => this.scene.remove(k.mesh));
    this.kibbles = [];
  }

  // 2号道具：湿纸巾擦嘴特效
  triggerWipeEffect(headWorldPos) {
    this.wipeAnimTimer = 0.85;
    this.wipeAnchor = headWorldPos.clone();
    this._burstParticles(headWorldPos, 12, 0x7dd3fc, 0.055, 2.2);
  }

  // 3号道具：喷水壶水雾爆射
  spawnSprayMist(catCenterPos) {
    const origin = new THREE.Vector3(catCenterPos.x + 1.6, 1.65, 1.85);
    const geo = new THREE.SphereGeometry(0.055, 8, 8);
    for (let i = 0; i < 32; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x7dd3fc : 0xe0f7fa,
        transparent: true,
        opacity: 0.85
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin);
      const dir = catCenterPos
        .clone()
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 1.1,
            (Math.random() - 0.3) * 0.9,
            (Math.random() - 0.5) * 0.8
          )
        )
        .sub(origin)
        .normalize()
        .multiplyScalar(6.5 + Math.random() * 4.5);

      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: dir,
        life: 0.42 + Math.random() * 0.2,
        maxLife: 0.62,
        gravity: -4.0
      });
    }
  }

  // CPU 死机故障像素块火花
  spawnGlitchSparks(centerPos) {
    const geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x00e5ff : 0xff2a55,
        transparent: true,
        opacity: 0.95
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(centerPos).add(new THREE.Vector3(0, 0.6, 0));
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 5.2,
        1.5 + Math.random() * 3.8,
        (Math.random() - 0.5) * 4.2
      );
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel,
        life: 0.65 + Math.random() * 0.35,
        maxLife: 1.0,
        gravity: -6.5
      });
    }
  }

  // 狂暴吸猫：爆爱心与猫毛球粒子
  spawnLoveBurst(pos, count = 4) {
    this._burstParticles(pos, count, 0xff4d8d, 0.09, 3.2, 2.5);
  }

  _burstParticles(origin, count, colorHex, radius, speed, upwardGravity = -5.5) {
    const geo = new THREE.SphereGeometry(radius, 10, 10);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xfff0f6 : colorHex,
        transparent: true,
        opacity: 0.95
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.7,
          (Math.random() - 0.2) * 0.5,
          (Math.random() - 0.5) * 0.6
        )
      );
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * speed,
        1.0 + Math.random() * speed,
        (Math.random() - 0.5) * speed
      );
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        gravity: upwardGravity
      });
    }
  }

  update(dt, time, isCpuError, isEating) {
    const clampedDt = Math.min(dt, 0.033);

    // 死机故障柔和呼吸色偏（<2.5Hz 安全频率）
    if (isCpuError) {
      this.glitchLight.intensity = 1.8;
      this.glitchLight.color.setHex(Math.sin(time * 12) > 0 ? 0x00e5ff : 0xff2a55);
    } else {
      this.glitchLight.intensity = 0;
    }

    // 红胶带呼吸动画
    if (this.tapeRing.visible) {
      const pulse = 1 + Math.sin(time * 8) * 0.03;
      this.tapeRing.scale.set(pulse, pulse, 1);
    }

    // 湿纸巾擦脸动画
    if (this.wipeAnimTimer > 0) {
      this.wipeAnimTimer -= clampedDt;
      this.wipeMesh.visible = this.wipeAnimTimer > 0;
      if (this.wipeAnchor) {
        this.wipeMesh.position.set(
          this.wipeAnchor.x - 0.15 + Math.sin(time * 28) * 0.28,
          this.wipeAnchor.y - 0.45,
          this.wipeAnchor.z + 0.52
        );
        this.wipeMesh.rotation.z = Math.sin(time * 24) * 0.35;
      }
    }

    // 猫粮掉落与逐颗被吃掉
    for (let i = this.kibbles.length - 1; i >= 0; i--) {
      const k = this.kibbles[i];
      if (!k.landed) {
        k.vy -= 18 * clampedDt;
        k.mesh.position.y += k.vy * clampedDt;
        if (k.mesh.position.y <= 0.09) {
          k.mesh.position.y = 0.09;
          k.landed = true;
        }
      } else if (isEating && Math.random() < clampedDt * 1.4) {
        this.scene.remove(k.mesh);
        this.kibbles.splice(i, 1);
      }
    }
    if (!isEating && this.kibbles.length > 0) {
      this.clearKibbles();
    }

    // 粒子更新
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= clampedDt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y += p.gravity * clampedDt;
      p.mesh.position.addScaledVector(p.vel, clampedDt);
      const ratio = p.life / p.maxLife;
      p.mesh.material.opacity = ratio;
      p.mesh.scale.setScalar(0.5 + ratio * 0.7);
    }
  }
}
