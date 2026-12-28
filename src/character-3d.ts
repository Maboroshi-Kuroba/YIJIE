/**
 * 游戏内实时 3D 角色（Three.js / WebGL），不是预渲染图片。
 * 每位角色按人设生成风格化 3D 半身人偶：肤色、发型、服装、眼镜、胡须与手持道具，
 * 带三点柔光、呼吸/摆头待机动画与行动高亮；左右坐席朝向桌心，不直愣愣面对镜头。
 */
import * as THREE from 'three';

export interface CharLook {
  skin: number;
  hair: number;
  coat: number;
  trousers: number;
  shirt: number;
  accent: number;
  hairStyle: 'short' | 'slick' | 'bob' | 'long' | 'shaved' | 'pony' | 'twin' | 'buzz';
  beard?: 'mustache' | 'full' | 'goatee';
  glasses?: boolean;
  hat?: 'cap' | 'helmet' | 'headband';
  female?: boolean;
  /** 右半身机械义体（双面人） */
  mechHalf?: boolean;
  /** 彩虹挑染（彩彩） */
  rainbow?: boolean;
  /** 手持道具 */
  prop?: 'cards' | 'coin' | 'chess' | 'die' | 'stone' | 'flag' | 'pen' | 'piece' | 'totem';
  cape?: boolean;
  hatColor?: number;
}

/** 19 个角色的建模参数：配色与配饰对应各自人设。 */
export const CHAR_LOOKS: Record<string, CharLook> = {
  xiangqi:     { skin: 0xe8c29c, hair: 0xd8d6d0, coat: 0x4a3224, trousers: 0x2d241d, shirt: 0x8b6b48, accent: 0xc9a05a, hairStyle: 'long', beard: 'full' },
  chess:       { skin: 0xeccbb0, hair: 0xb9bcc4, coat: 0x2a2f38, trousers: 0x22262d, shirt: 0xf2f2f2, accent: 0x8c7448, hairStyle: 'slick', glasses: true, prop: 'chess' },
  shogi:       { skin: 0xf0cfb0, hair: 0x1c1e24, coat: 0x243454, trousers: 0x1e2636, shirt: 0xf1ead8, accent: 0xb08a4c, hairStyle: 'short', prop: 'piece' },
  gomoku:      { skin: 0xf0c9a0, hair: 0x22242a, coat: 0xc8342b, trousers: 0x2b3038, shirt: 0xf6f4ef, accent: 0xffffff, hairStyle: 'short', hat: 'cap', hatColor: 0xc8342b, prop: 'stone' },
  weiqi:       { skin: 0xe4bfa0, hair: 0x2a2a2a, coat: 0x8c8a82, trousers: 0x6d6b64, shirt: 0xa9a69d, accent: 0x5a4632, hairStyle: 'shaved', beard: 'goatee', prop: 'stone' },
  checkers:    { skin: 0xf4d2b4, hair: 0x5b3b2c, coat: 0xf0b8cc, trousers: 0xf7e6ec, shirt: 0xffffff, accent: 0xd96a97, hairStyle: 'twin', female: true },
  animal:      { skin: 0xc79263, hair: 0x201a16, coat: 0x3b4d31, trousers: 0x4a3928, shirt: 0x6b5338, accent: 0xd8c8a0, hairStyle: 'long', beard: 'goatee', prop: 'totem' },
  flight:      { skin: 0xf0cba8, hair: 0x2c241e, coat: 0x213d6b, trousers: 0x1c3258, shirt: 0xf6f7fa, accent: 0xd9ad4e, hairStyle: 'short', hat: 'cap', hatColor: 0x1b335c, prop: 'die' },
  reversi:     { skin: 0xefd3bd, hair: 0xd8dce2, coat: 0x202127, trousers: 0x1b1c20, shirt: 0xf2f2ef, accent: 0xd8d8d2, hairStyle: 'slick', cape: true, prop: 'stone' },
  connect4:    { skin: 0xe6bf99, hair: 0x3a3026, coat: 0x3d6e9e, trousers: 0x2c4d70, shirt: 0xdfe6ed, accent: 0xc98a2e, hairStyle: 'buzz', prop: 'piece' },
  connect6:    { skin: 0xf2cfae, hair: 0x2a2623, coat: 0x243d6e, trousers: 0x2b3340, shirt: 0xf5f4f0, accent: 0xe8e0c8, hairStyle: 'short', glasses: true, prop: 'piece' },
  minesweeper: { skin: 0xd9ad84, hair: 0x272420, coat: 0x6e7050, trousers: 0x565a40, shirt: 0x8a8e68, accent: 0xc93a2b, hairStyle: 'buzz', hat: 'helmet', hatColor: 0x5d6347, prop: 'flag' },
  sudoku:      { skin: 0xf0cfb2, hair: 0xe5e5e2, coat: 0x6b5742, trousers: 0x4c3e30, shirt: 0xe9e2d2, accent: 0x9b2f2f, hairStyle: 'slick', glasses: true, beard: 'mustache', prop: 'pen' },
  klotski:     { skin: 0xe9c29b, hair: 0x1e1e22, coat: 0x35517a, trousers: 0x28313c, shirt: 0xe7e2d4, accent: 0xb84a3a, hairStyle: 'short', hat: 'headband', hatColor: 0xc44334 },
  doudizhu:    { skin: 0xebc19a, hair: 0x1d1c1c, coat: 0x8f2323, trousers: 0x2a1d1c, shirt: 0xbf3232, accent: 0xe3b44b, hairStyle: 'slick', beard: 'mustache', prop: 'cards' },
  uno:         { skin: 0xf3cdb0, hair: 0x2c2a34, coat: 0x3a63d8, trousers: 0x263252, shirt: 0xf6c83c, accent: 0x49b86a, hairStyle: 'bob', female: true, rainbow: true, prop: 'cards' },
  junqi:       { skin: 0xdcb28a, hair: 0x232420, coat: 0x424d36, trousers: 0x353e2b, shirt: 0x4b573d, accent: 0xc0322b, hairStyle: 'buzz', hat: 'cap', hatColor: 0x3d4832, prop: 'piece' },
  guandan:     { skin: 0xe8c3a0, hair: 0x26292d, coat: 0x2c4062, trousers: 0x252c38, shirt: 0xd9e2ea, accent: 0x6fae94, hairStyle: 'short', prop: 'cards' },
  // 双面人：赌场老板，丝绒酒红礼服 + 半机械义体 + 单片机械目镜（横跨全脸的护目带已去掉），不戴执法帽
  tavern:      { skin: 0xe3b997, hair: 0x2b2524, coat: 0x7d1c24, trousers: 0x2d3036, shirt: 0x3a2226, accent: 0xd9ad4e, hairStyle: 'slick', mechHalf: true, cape: true, prop: 'coin' },
};

/** 哑光柔和高光，避免塑料积木感 */
const mat = (color: number, metalness = 0.02, roughness = 0.86, emissive = 0x000000) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity: emissive ? 0.35 : 0 });

interface CharacterRig {
  root: THREE.Group;
  upper: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  glow: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
  baseColors: number[];
}

/** 用柔和曲面拼出风格化 3D 半身人偶，避免尖角/粗胶囊带来的恐怖谷。 */
function buildCharacter(look: CharLook): CharacterRig {
  const root = new THREE.Group();
  const materials: THREE.MeshStandardMaterial[] = [];
  const M = (color: number, metalness = 0.02, roughness = 0.86, emissive = 0x000000) => {
    const m = mat(color, metalness, roughness, emissive);
    materials.push(m);
    return m;
  };
  const skin = M(look.skin, 0, 0.9);
  const coat = M(look.coat);
  const trousers = M(look.trousers);
  const shirt = M(look.shirt, 0, 0.9);
  const accent = M(look.accent, look.mechHalf ? 0.65 : 0.15, 0.5);
  const hair = M(look.hair, 0, 0.92);
  const ink = M(0x2b2624, 0, 0.8);
  const lip = M(0x9c6254, 0, 0.9);
  const leather = M(0x2b2422, 0.03, 0.82);
  const mech = M(0x5a616c, 0.72, 0.42);
  const mechDark = M(0x2b3038, 0.65, 0.5);
  const redHalf = M(0xb93630, 0.04, 0.8);
  const redGlow = M(0xff4a3c, 0.2, 0.3, 0xff2418);
  const visor = new THREE.MeshStandardMaterial({
    color: 0xa8d6ee, metalness: 0.12, roughness: 0.22, transparent: true, opacity: 0.86,
  });
  materials.push(visor);

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material,
               x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  /** 柔和椭球，用来做脸颊、发束、衣领等圆润部件 */
  const oval = (parent: THREE.Object3D, r: number, sx: number, sy: number, sz: number,
                m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
    add(parent, new THREE.SphereGeometry(r, 14, 10), m, x, y, z, rx, ry, rz).scale.set(sx, sy, sz);

  const height = look.female ? 1.64 : 1.78;
  const s = height / 1.78;
  root.scale.setScalar(s);

  const smoothCurve = (pts: [number, number, number][]) =>
    new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const strand = (parent: THREE.Object3D, pts: [number, number, number][], r: number, m: THREE.Material, seg = 16) =>
    add(parent, new THREE.TubeGeometry(smoothCurve(pts), seg, r, 8, false), m);
  /** 连续曲面雕塑头骨：下颌自然收窄，不用第二颗球拼下巴 */
  const sculptGeo = (radius: number, phiStart = 0, phiLength = Math.PI * 2) => {
    const g = new THREE.SphereGeometry(radius, phiLength >= Math.PI * 2 ? 40 : 24, 32, phiStart, phiLength);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i) * 1.07, z = pos.getZ(i) * 0.95;
      const t = Math.max(0, Math.min(1, (-y - 0.025) / 0.12));
      x *= 1 - 0.27 * t * t;
      if (z > 0) { z *= 1 - 0.08 * t; z += 0.014 * t * t; }
      // 颧骨微隆
      const cheek = Math.exp(-((y + 0.008) ** 2) / 0.0012) * Math.max(0, z / radius);
      x *= 1 + 0.035 * cheek;
      pos.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  };

  // 腿与鞋（半身构图下大多被桌面遮住，保留完整模型）
  for (const side of [-1, 1]) {
    const legMat = look.mechHalf && side === 1 ? mech : trousers;
    add(root, new THREE.CapsuleGeometry(0.082, 0.58, 6, 16), legMat, side * 0.115, 0.46, 0);
    oval(root, 0.1, 0.7, 0.5, 1.3, look.mechHalf && side === 1 ? mechDark : leather,
         side * 0.115, 0.055, 0.045);
  }
  oval(root, 0.18, 1, 0.42, 0.78, trousers, 0, 0.82, 0);

  // 上半身：车削收腰西装（宽肩、收腰、胸廓自然过渡，不再是圆桶）
  const upper = new THREE.Group();
  upper.position.y = 0.88;
  root.add(upper);
  const profile: [number, number][] = [
    [0, 0.005], [0.15, 0.01], [0.168, 0.06], [0.158, 0.17], [0.166, 0.26],
    [0.188, 0.36], [0.208, 0.44], [0.202, 0.485], [0.15, 0.52], [0.07, 0.535], [0, 0.535],
  ];
  const torsoGeo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40);
  add(upper, torsoGeo, coat).scale.set(1, 1, 0.76);
  // 衬衫前襟（弧面梯形，贴合胸廓）
  const shirtShape = new THREE.Shape();
  shirtShape.moveTo(0, 0.19);
  shirtShape.quadraticCurveTo(0.052, 0.30, 0.072, 0.44);
  shirtShape.quadraticCurveTo(0.03, 0.515, 0, 0.52);
  shirtShape.quadraticCurveTo(-0.03, 0.515, -0.072, 0.44);
  shirtShape.quadraticCurveTo(-0.052, 0.30, 0, 0.19);
  const torsoR = (y: number) => {
    const yy = Math.max(profile[0][1], Math.min(0.53, y));
    for (let i = 1; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      if (yy >= y0 && yy <= y1 && y1 > y0) return r0 + (r1 - r0) * ((yy - y0) / (y1 - y0));
    }
    return 0.16;
  };
  const wrapTorso = (geo: THREE.BufferGeometry, extra = 0) => {
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const r = torsoR(y), cx = Math.max(-r * 0.92, Math.min(r * 0.92, x));
      p.setZ(i, Math.sqrt(Math.max(0, r * r - cx * cx)) * 0.76 + z + extra);
    }
    geo.computeVertexNormals();
    return geo;
  };
  add(upper, wrapTorso(new THREE.ExtrudeGeometry(shirtShape, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 3, curveSegments: 14 })), shirt);
  // 弧形西装驳领（带圆角厚度，贴合胸廓曲面，不用方块）
  for (const side of [-1, 1]) {
    const lp = new THREE.Shape();
    lp.moveTo(0.062, 0.50);
    lp.quadraticCurveTo(0.118, 0.46, 0.112, 0.40);
    lp.quadraticCurveTo(0.088, 0.30, 0.032, 0.21);
    lp.quadraticCurveTo(0.048, 0.33, 0.062, 0.50);
    const lapel = add(upper, wrapTorso(new THREE.ExtrudeGeometry(lp, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3, curveSegments: 12 }), 0.004),
      look.mechHalf && side === 1 ? mechDark : coat);
    lapel.scale.x = side;
  }
  // 领带与领结细节（贴合前襟）
  oval(upper, 0.021, 1, 0.85, 0.42, accent, 0, 0.475, Math.sqrt(Math.max(0, torsoR(0.475) ** 2)) * 0.76 + 0.012);
  strand(upper, [[0, 0.455, torsoR(0.455) * 0.76 + 0.012], [0, 0.36, torsoR(0.36) * 0.76 + 0.013], [0, 0.24, torsoR(0.24) * 0.76 + 0.012]], 0.01, accent, 10);
  for (const y of [0.19, 0.11]) oval(upper, 0.0085, 1, 1, 0.6, accent, 0, y, torsoR(y) * 0.76 + 0.008);
  if (look.mechHalf) {
    // 赌场老板右半身机械义体胸甲：流线型曲面金属 + 金色滚边 + 发光核心（贴合西装曲线）
    const plateGeo = new THREE.SphereGeometry(0.175, 24, 20, Math.PI * 0.5, Math.PI, 0.75, 1.05);
    add(upper, wrapTorso(plateGeo, 0.006), mech, 0, 0, 0);
    strand(upper, [[0.02, 0.50, torsoR(0.50) * 0.76 + 0.014], [0.075, 0.37, torsoR(0.37) * 0.76 + 0.014], [0.095, 0.22, torsoR(0.22) * 0.76 + 0.014]], 0.0035, accent, 14);
    oval(upper, 0.022, 1, 1, 0.55, redGlow, 0.105, 0.375, torsoR(0.375) * 0.76 + 0.016);
    // 丝绒礼服金色怀表链弧线（贴合右襟）
    strand(upper, [[-0.075, 0.25, torsoR(0.25) * 0.76 + 0.012], [-0.02, 0.215, torsoR(0.215) * 0.76 + 0.014], [0.055, 0.245, torsoR(0.245) * 0.76 + 0.012]], 0.0026, accent, 16);
  }
  if (look.cape) {
    // 弧形披风：圆柱后扇面并带柔和垂坠波浪，不再是方盒子
    const capeGeo = new THREE.CylinderGeometry(0.195, 0.33, 0.78, 36, 12, true, Math.PI - 1.28, 2.56);
    const cp = capeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const down = (0.39 - y) / 0.78;
      const wave = Math.sin(Math.atan2(x, z) * 9) * 0.016 * down;
      cp.setXYZ(i, x * (1 + down * 0.12), y, z - wave - down * 0.055);
    }
    capeGeo.computeVertexNormals();
    const capeMat = M(look.mechHalf ? 0x35161b : look.coat, 0.04, 0.82);
    capeMat.side = THREE.DoubleSide;
    add(upper, capeGeo, capeMat, 0, 0.15, -0.01);
    // 领口金链搭扣
    for (const side of [-1, 1]) oval(upper, 0.018, 1, 1, 0.6, accent, side * 0.11, 0.49, 0.105);
  }
  // 圆润肩部
  for (const side of [-1, 1])
    oval(upper, 0.088, 1, 0.95, 0.96, look.mechHalf && side === 1 ? mech : coat,
         side * 0.202, 0.45, 0);

  // 手臂：一条连续弯管（肩→肘→腕自然前屈），手掌带拇指，去掉积木节段
  const makeArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.21, 0.445, 0);
    g.rotation.x = -0.06;
    upper.add(g);
    const sleeve = look.mechHalf && side === 1 ? mech : coat;
    strand(g, [[0, 0.01, 0], [side * 0.025, -0.14, 0.012], [side * 0.032, -0.26, 0.045], [side * 0.028, -0.39, 0.085], [side * 0.024, -0.47, 0.11]], 0.05, sleeve, 24);
    // 袖口
    oval(g, 0.05, 1, 0.42, 1, look.mechHalf && side === 1 ? mechDark : shirt, side * 0.024, -0.465, 0.106);
    const handMat = look.mechHalf && side === 1 ? mech : skin;
    oval(g, 0.044, 0.88, 1.12, 0.72, handMat, side * 0.024, -0.515, 0.122);
    // 拇指（朝向身体内侧）
    oval(g, 0.019, 0.72, 1.5, 0.72, handMat, side * 0.002, -0.5, 0.142, 0.3, 0, side * 0.5);
    return g;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // 手持道具（挂在右手）
  const prop = look.prop ?? 'none';
  if (prop === 'cards') {
    for (let i = 0; i < 3; i++)
      add(armR, new THREE.BoxGeometry(0.07, 0.1, 0.006), i === 1 ? accent : shirt,
          0.075 + i * 0.02, -0.59, 0.09 + i * 0.01, -0.3, -0.3 + i * 0.18, 0.1);
  } else if (prop === 'coin') {
    add(armR, new THREE.CylinderGeometry(0.055, 0.055, 0.012, 20), accent, 0.075, -0.61, 0.1, Math.PI / 2);
  } else if (prop === 'chess') {
    add(armR, new THREE.CylinderGeometry(0.024, 0.045, 0.1, 12), shirt, 0.075, -0.56, 0.1);
    oval(armR, 0.03, 1, 1, 1, shirt, 0.075, -0.49, 0.1);
  } else if (prop === 'die') {
    add(armR, new THREE.BoxGeometry(0.08, 0.08, 0.08), shirt, 0.075, -0.62, 0.1, 0.3, 0.4, 0.2);
  } else if (prop === 'stone') {
    oval(armR, 0.04, 1, 0.75, 1, ink, 0.075, -0.61, 0.1);
  } else if (prop === 'flag') {
    add(armR, new THREE.CylinderGeometry(0.007, 0.007, 0.3, 8), leather, 0.075, -0.48, 0.1);
    add(armR, new THREE.BoxGeometry(0.12, 0.075, 0.008), M(0xd13a2f), 0.13, -0.36, 0.1);
  } else if (prop === 'pen') {
    add(armR, new THREE.CylinderGeometry(0.007, 0.007, 0.18, 8), accent, 0.075, -0.6, 0.1, 0, 0, 0.5);
  } else if (prop === 'piece') {
    add(armR, new THREE.BoxGeometry(0.07, 0.018, 0.1), M(0xc59a62), 0.075, -0.61, 0.1, 0, 0.3);
  } else if (prop === 'totem') {
    add(armR, new THREE.CylinderGeometry(0.02, 0.025, 0.3, 8), M(0x7a5736), 0.075, -0.48, 0.1);
    add(armR, new THREE.ConeGeometry(0.045, 0.09, 6), M(0xe3d6bb), 0.075, -0.29, 0.1);
  }

  // 短脖（带衣领过渡）+ 连续雕塑头骨（不拼下巴球）
  add(upper, new THREE.CylinderGeometry(0.05, 0.058, 0.075, 16), skin, 0, 0.56, 0);
  add(upper, new THREE.TorusGeometry(0.064, 0.012, 8, 24), shirt, 0, 0.532, 0, Math.PI / 2 - 0.22);
  const head = new THREE.Group();
  head.position.y = 0.695;
  upper.add(head);
  if (!look.mechHalf) {
    add(head, sculptGeo(0.142), skin);
  } else {
    // 双面人：观众左半血肉疤痕（phi -π/2..π/2 → x<0）/ 观众右半冷灰机械（phi π/2..3π/2 → x>0），同一曲面贴合
    const scar = M(0xc97b68, 0.05, 0.78);
    add(head, sculptGeo(0.1425, -Math.PI * 0.5, Math.PI), scar);
    add(head, sculptGeo(0.143, Math.PI * 0.5, Math.PI), mech);
    // 中线缝合凹槽与铆钉
    strand(head, [[0, 0.135, 0.045], [0, 0.08, 0.118], [0, 0.0, 0.134], [0, -0.07, 0.122], [0, -0.12, 0.082]], 0.0022, mechDark, 20);
    for (let i = 0; i < 5; i++) oval(head, 0.0045, 1, 1, 0.7, accent, 0, 0.105 - i * 0.046, 0.127 + (i === 0 ? -0.006 : 0.006));
  }
  // 小耳（贴合头侧曲面）
  for (const side of [-1, 1])
    oval(head, 0.02, 0.55, 1.05, 0.72, look.mechHalf && side === 1 ? mechDark : skin, side * 0.133, -0.008, -0.008);

  // 眉毛用弯管弧线，不用方盒子
  const brow = (side: number, m: THREE.Material) =>
    strand(head, [[side * 0.026, 0.044, 0.124], [side * 0.048, 0.052, 0.122], [side * 0.07, 0.043, 0.11]], 0.0042, m, 12);

  // 五官：柔和眼白 + 瞳孔 + 小圆鼻 + 微笑弧（双面人左眼正常肉身，右眼机械镜头）
  if (!look.mechHalf) {
    for (const side of [-1, 1]) {
      oval(head, 0.015, 1, 1.1, 0.38, M(0xfaf6ef, 0, 0.9), side * 0.048, 0.012, 0.12);
      oval(head, 0.0085, 1, 1.15, 0.45, ink, side * 0.048, 0.011, 0.125);
      oval(head, 0.003, 1, 1, 1, M(0xffffff, 0, 0.4), side * 0.045, 0.016, 0.129);
      brow(side, hair);
    }
    oval(head, 0.014, 0.55, 0.85, 0.55, skin, 0, -0.018, 0.128);
    add(head, new THREE.TorusGeometry(0.02, 0.003, 6, 16, Math.PI * 0.85), lip, 0, -0.05, 0.122, 0, 0, Math.PI);
  }
  if (look.mechHalf) {
    // 左眼：正常肉身眼睛与眉毛
    oval(head, 0.015, 1, 1.1, 0.38, M(0xfaf6ef, 0, 0.9), -0.048, 0.012, 0.12);
    oval(head, 0.0085, 1, 1.15, 0.45, ink, -0.048, 0.011, 0.125);
    brow(-1, hair);
    // 右眼：单片机械目镜（金属圆环 + 发光琥珀镜片 + 太阳穴挂臂），不再横跨全脸
    add(head, new THREE.TorusGeometry(0.026, 0.0055, 10, 28), accent, 0.048, 0.014, 0.128);
    oval(head, 0.022, 1, 1, 0.32, M(0xffb52e, 0.3, 0.25, 0xff8c00), 0.048, 0.014, 0.126);
    oval(head, 0.007, 1, 1, 0.3, ink, 0.048, 0.014, 0.133);
    strand(head, [[0.073, 0.016, 0.124], [0.108, 0.018, 0.09], [0.133, 0.012, 0.03]], 0.0035, accent, 14);
    // 鼻梁与半机械冷峻嘴角
    oval(head, 0.013, 0.5, 0.9, 0.5, mech, 0, -0.018, 0.13);
    strand(head, [[-0.022, -0.055, 0.12], [0, -0.062, 0.126], [0.022, -0.052, 0.122]], 0.0032, mechDark, 10);
    // 右下颊流线型金属护甲片
    oval(head, 0.045, 0.88, 0.72, 0.38, mechDark, 0.062, -0.085, 0.098, 0.2, 0.45, -0.2);
  }
  // 眼镜
  if (look.glasses) {
    for (const side of [-1, 1])
      add(head, new THREE.TorusGeometry(0.031, 0.004, 6, 16), M(0xc9a55c, 0.7, 0.35), side * 0.048, 0.012, 0.132);
    add(head, new THREE.BoxGeometry(0.032, 0.005, 0.005), M(0xc9a55c, 0.7, 0.35), 0, 0.012, 0.132);
  }
  // 胡须
  if (look.beard === 'mustache')
    oval(head, 0.045, 1, 0.22, 0.25, hair, 0, -0.044, 0.128);
  else if (look.beard === 'full') {
    oval(head, 0.085, 0.95, 1.05, 0.7, hair, 0, -0.11, 0.055);
    oval(head, 0.045, 1, 0.22, 0.25, hair, 0, -0.045, 0.128);
  } else if (look.beard === 'goatee')
    add(head, new THREE.ConeGeometry(0.028, 0.07, 8), hair, 0, -0.14, 0.1, Math.PI);

  // 发型：贴合头型的发帽 + 自然的刘海/侧发，绝不挡脸
  if (look.hairStyle !== 'shaved') {
    const cap = add(head, new THREE.SphereGeometry(0.146, 18, 14, 0, Math.PI * 2, 0, 1.14),
      look.rainbow ? M(0x3a3550, 0, 0.92) : hair, 0, 0.015, -0.01);
    cap.scale.set(1.02, 1.04, 1.02);
    // 后脑发片，让短发也有完整轮廓
    const back = add(head, new THREE.SphereGeometry(0.147, 16, 12, Math.PI, Math.PI, 0.9, 1.3),
      look.rainbow ? M(0x3a3550, 0, 0.92) : hair, 0, 0.01, -0.012);
    back.scale.set(1.02, 1.04, 1.02);
    // 前额弧形发缕：用弯管发束梳向两侧/脑后，不用扁片或方块刘海
    const strandMat = look.rainbow ? M(0x3a3550) : hair;
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.03;
      strand(head, [[x * 0.4, 0.115, 0.088], [x * 0.85, 0.098, 0.124], [x * 1.18, 0.072, 0.124]], 0.014, strandMat, 10);
    }
    if (look.hairStyle === 'slick') {
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.026;
        strand(head, [[x * 0.5, 0.118, 0.095], [x, 0.148, 0.04], [x * 1.1, 0.128, -0.04], [x * 1.05, 0.095, -0.11]], 0.013, strandMat, 14);
      }
    }
    if (look.hairStyle === 'bob' || look.hairStyle === 'long') {
      const len = look.hairStyle === 'long' ? 0.26 : 0.14;
      for (const side of [-1, 1])
        oval(head, 0.068, 0.34, len / 0.14, 0.72, hair, side * 0.132, -len * 0.42, -0.05);
      oval(head, 0.12, 1, len / 0.18, 0.35, hair, 0, -len * 0.3, -0.11);
    }
    if (look.hairStyle === 'pony' || look.hairStyle === 'twin') {
      const tie = (side: number) => {
        add(head, new THREE.CapsuleGeometry(0.028, 0.13, 4, 8), hair,
          side === 0 ? 0 : side * 0.125, -0.13, -0.125, 0.22, 0, side * 0.1);
        oval(head, 0.022, 1, 1, 1, accent, side === 0 ? 0 : side * 0.118, -0.04, -0.125);
      };
      if (look.hairStyle === 'twin') { tie(-1); tie(1); } else tie(0);
    }
    if (look.rainbow) {
      const rainbow = [0xe5453e, 0xf3b62b, 0x49b86a, 0x2d72c9];
      rainbow.forEach((c, i) => oval(head, 0.02, 0.35, 1.0, 0.3, M(c),
        -0.06 + i * 0.04, 0.115, 0.08, -0.35, 0, -0.1));
    }
  }
  // 帽子
  const hatColor = look.hatColor ?? look.coat;
  if (look.hat === 'cap') {
    oval(head, 0.16, 1, 0.42, 1, M(hatColor), 0, 0.145, -0.005);
    oval(head, 0.1, 1.25, 0.09, 0.72, M(hatColor), 0, 0.12, 0.13, -0.1);
  } else if (look.hat === 'helmet') {
    add(head, new THREE.SphereGeometry(0.16, 18, 12, 0, Math.PI * 2, 0, 1.28), M(hatColor, 0.12, 0.6), 0, 0.03, -0.004);
    oval(head, 0.11, 1.5, 0.1, 0.5, M(hatColor), 0, 0.02, 0.12);
  } else if (look.hat === 'headband') {
    add(head, new THREE.CylinderGeometry(0.152, 0.152, 0.028, 18), M(hatColor), 0, 0.08, 0);
    oval(head, 0.028, 0.35, 1.1, 0.3, M(hatColor), 0.09, 0.01, -0.13, 0, 0, 0.25);
  }

  // 脚底高亮环（当前行动者）
  const glow = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.31, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0, side: THREE.DoubleSide }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.008;
  root.add(glow);

  return { root, upper, head, armL, armR, glow, materials, baseColors: materials.map(m => m.color.getHex()) };
}

interface Slot {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  key: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  rig: CharacterRig | null;
  charId: string;
  active: boolean;
  out: boolean;
  phase: number;
}

const slots = new Map<number, Slot>();
let layer: HTMLElement | null = null;
let personaLayer: HTMLElement | null = null;
let personaSlot: Slot | null = null;
let raf = 0;
let lastFrame = 0;
let disposed = false;

function ensureLayer(): HTMLElement {
  if (layer && layer.parentElement === document.body) return layer;
  layer = document.createElement('div');
  layer.className = 'ai-3d-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  return layer;
}

function ensurePersonaLayer(): HTMLElement {
  if (personaLayer && personaLayer.parentElement === document.body) return personaLayer;
  personaLayer = document.createElement('div');
  personaLayer.className = 'ai-3d-layer persona-3d-layer';
  personaLayer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(personaLayer);
  return personaLayer;
}

function createSlot(index: number, hostLayer: HTMLElement, portrait = false): Slot | null {
  const canvas = document.createElement('canvas');
  canvas.className = portrait ? 'ai-3d-canvas persona-3d-canvas' : 'ai-3d-canvas';
  canvas.dataset.slot = String(index);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e4, 0x4a5662, 1.75));
  const key = new THREE.DirectionalLight(0xffe9cc, 1.65);
  key.position.set(2.2, 3.8, 3.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xa8c4ee, 0.75);
  rim.position.set(-2.4, 2.6, -2.6);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(portrait ? 35 : 32, 0.45, 0.1, 20);
  if (portrait) {
    // 资料卡圆框头像：聚焦头部（世界 y≈1.575），头顶发/帽到领口完整落在圆内
    camera.position.set(0, 1.62, 1.04);
    camera.lookAt(0, 1.56, 0);
  } else {
    // 坐席半身构图：头肩与西装上半身充满画面，桌面边缘恰好接在人物下方
    camera.position.set(0, 1.41, 1.72);
    camera.lookAt(0, 1.33, 0);
  }
  // 地面柔影（透明贴图，不遮桌布）
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,.45)');
  grad.addColorStop(0.55, 'rgba(0,0,0,.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.55),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  scene.add(shadow);
  hostLayer.appendChild(canvas);
  return { canvas, renderer, scene, camera, key, rim, rig: null, charId: '', active: false, out: false, phase: index * 1.7 };
}

function setCharacter(slot: Slot, charId: string): void {
  if (slot.charId === charId && slot.rig) return;
  if (slot.rig) {
    slot.scene.remove(slot.rig.root);
    slot.rig.root.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(m => m.dispose());
      }
    });
  }
  const look = CHAR_LOOKS[charId] ?? CHAR_LOOKS.doudizhu;
  slot.rig = buildCharacter(look);
  slot.scene.add(slot.rig.root);
  slot.charId = charId;
}

function animateSlot(slot: Slot, t: number): void {
  if (!slot.rig || !slot.canvas.isConnected) return;
  const { rig } = slot;
  const breathe = Math.sin(t * 1.8 + slot.phase);
  rig.upper.position.y = 0.88 + breathe * 0.005;
  rig.head.rotation.y = Math.sin(t * 0.65 + slot.phase) * 0.08;
  rig.head.rotation.x = Math.sin(t * 0.9 + slot.phase) * 0.025;
  rig.armL.rotation.x = -0.06 + breathe * 0.018;
  rig.armR.rotation.x = -0.06 - breathe * 0.018;
  const targetGlow = slot.active ? 0.65 + Math.sin(t * 3.4) * 0.14 : 0;
  (rig.glow.material as THREE.MeshBasicMaterial).opacity = targetGlow;
  rig.root.scale.setScalar((CHAR_LOOKS[slot.charId]?.female ? 1.64 : 1.78) / 1.78 * (slot.active ? 1.035 : 1));
  slot.key.intensity = slot.active ? 1.95 : slot.out ? 0.95 : 1.65;
  slot.rim.intensity = slot.active ? 1.1 : 0.75;
  slot.renderer.render(slot.scene, slot.camera);
}

function tick(now: number): void {
  raf = requestAnimationFrame(tick);
  // 窗口不可见时浏览器自身会节流 rAF，这里只按帧间隔节流，避免后台窗口恢复后空白
  if (now - lastFrame < 32) return;
  lastFrame = now;
  const t = now / 1000;
  slots.forEach(slot => animateSlot(slot, t));
  if (personaSlot) animateSlot(personaSlot, t);
}

/** 角色资料卡里的实时 3D 半身像，随当前游戏角色切换。 */
export function syncPersona3d(host: HTMLElement, charId: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (!host.isConnected || host.offsetParent === null || host.getBoundingClientRect().width === 0) {
    hidePersona3d();
    return;
  }
  const hostLayer = ensurePersonaLayer();
  if (!personaSlot || !personaSlot.canvas.isConnected) {
    personaSlot = createSlot(-1, hostLayer, true);
    if (!personaSlot) return;
  }
  setCharacter(personaSlot, charId);
  personaSlot.active = false;
  personaSlot.out = false;
  if (personaSlot.rig) personaSlot.rig.root.rotation.y = -0.12;
  const r = host.getBoundingClientRect();
  const w = Math.max(24, Math.round(r.width)), h = Math.max(24, Math.round(r.height));
  const canvas = personaSlot.canvas;
  canvas.style.left = `${r.left.toFixed(1)}px`;
  canvas.style.top = `${r.top.toFixed(1)}px`;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  personaSlot.camera.aspect = w / h;
  personaSlot.camera.updateProjectionMatrix();
  personaSlot.renderer.setSize(w, h, false);
  animateSlot(personaSlot, performance.now() / 1000);
  if (!raf && !disposed) raf = requestAnimationFrame(tick);
}

export function hidePersona3d(): void {
  if (personaSlot) {
    personaSlot.renderer.dispose();
    personaSlot.canvas.remove();
    personaSlot = null;
  }
  personaLayer?.remove();
  personaLayer = null;
}

/** 每个牌桌座位朝向桌心的水平转角（相机从 +z 看向角色，+y 旋转把脸转向 +x 桌心）。 */
export const SEAT_YAW: Record<number, number> = {
  1: 1.02,   // 西家：侧身朝右前方桌心
  2: 0,      // 对家：正对桌心（也就是镜头）
  3: -1.02,  // 东家：侧身朝左前方桌心
};

/** 每次牌桌重绘后调用：按 .ai-figure 占位符同步 3D 角色的位置、人设与状态。 */
export function sync3dFigures(cardTable: HTMLElement): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const anchors = [...cardTable.querySelectorAll<HTMLElement>('.ai-figure[data-seat]')];
  if (!anchors.length) {
    layer?.remove();
    layer = null;
    return;
  }
  const host = ensureLayer();
  const tableEl = cardTable.querySelector<HTMLElement>('.dd-table, .gd-table, .uno-table, .tv-table');
  const tr = tableEl?.getBoundingClientRect();
  // 层是 fixed、覆盖整屏：全部用视口坐标，跟每个座位真实的 DOM 块走，不漂到屏幕角落
  const tableRect = tr ?? cardTable.getBoundingClientRect();
  const tcx = tableRect.left + tableRect.width / 2;
  const tw = tableRect.width;
  const personaCard = document.querySelector<HTMLElement>('#persona-card');
  const cardBottom = personaCard && !personaCard.hidden && personaCard.offsetParent !== null
    ? personaCard.getBoundingClientRect().bottom : 0;
  const topLimit = Math.max(6, cardBottom + 6, tr ? tr.top - 6 : 6);
  const seen = new Set<number>();
  anchors.forEach((anchor, idx) => {
    const seat = Number(anchor.dataset.seat ?? idx);
    const charId = anchor.dataset.game || 'doudizhu';
    const active = anchor.classList.contains('active');
    const out = anchor.classList.contains('out');
    let slot = slots.get(seat);
    if (!slot || !slot.canvas.isConnected) {
      slot = createSlot(seat, host);
      if (!slot) return;
      slots.set(seat, slot);
    }
    seen.add(seat);
    setCharacter(slot, charId);
    slot.active = active;
    slot.out = out;

    const seatEl = anchor.closest<HTMLElement>('.tv-seat, .dd-seat, .gd-seat, .uno-seat') ?? anchor;
    const sr = seatEl.getBoundingClientRect();
    const nameEl = seatEl.querySelector<HTMLElement>('.dd-seat-name, .uno-seat-name');
    const nr = nameEl?.getBoundingClientRect();
    const cx = sr.left + sr.width / 2;
    // 按座位在牌桌上的真实方位判断上/左/右，兼容斗地主两家、酒馆与掼蛋四家
    const isTop = sr.top < tableRect.top + tableRect.height * 0.3 && Math.abs(cx - tcx) < tw * 0.22;
    const role: 'top' | 'left' | 'right' = isTop ? 'top' : (cx < tcx ? 'left' : 'right');

    const desiredH = Math.min(196, Math.max(120, tableRect.height * (isTop ? 0.32 : 0.31)));
    let w: number, h: number, x: number, y: number;
    if (role === 'top') {
      // 对家站在自己名牌正上方：脚底严格对齐名牌上沿，空间不足时向上贴边也绝不下压名牌
      const bottom = nr ? nr.top - 3 : sr.top - 2;
      const minTop = Math.max(6, cardBottom + 6);
      h = Math.max(56, Math.min(desiredH, bottom - minTop));
      w = h * 0.66;
      x = cx - w / 2;
      y = Math.max(6, bottom - h);
    } else if (role === 'left') {
      // 西家站在座位名牌整块外侧左旁（0 重叠），面朝桌心，不遮名字也不遮牌扇
      const bottom = (nr ? nr.bottom : sr.top + sr.height * 0.5) + 2;
      h = Math.max(92, Math.min(desiredH, bottom - topLimit));
      w = h * 0.66;
      x = Math.min(sr.left, nr ? nr.left : sr.left) - w - 2;
      y = bottom - h;
    } else {
      const bottom = (nr ? nr.bottom : sr.top + sr.height * 0.5) + 2;
      h = Math.max(92, Math.min(desiredH, bottom - topLimit));
      w = h * 0.66;
      x = Math.max(sr.right, nr ? nr.right : sr.right) + 2;
      y = bottom - h;
    }
    x = Math.max(6, Math.min(window.innerWidth - w - 6, x));
    y = role === 'top'
      ? Math.max(6, Math.min(window.innerHeight - h - 6, y))
      : Math.max(topLimit, Math.min(window.innerHeight - h - 6, y));
    slot.canvas.style.left = `${x.toFixed(1)}px`;
    slot.canvas.style.top = `${y.toFixed(1)}px`;
    slot.canvas.style.width = `${w.toFixed(1)}px`;
    slot.canvas.style.height = `${h.toFixed(1)}px`;
    slot.camera.aspect = w / h;
    slot.camera.updateProjectionMatrix();
    slot.renderer.setSize(Math.round(w), Math.round(h), false);
    // 左右两家侧身朝桌心，上家正对桌心（镜头）
    if (slot.rig) slot.rig.root.rotation.y = role === 'left' ? SEAT_YAW[1] : role === 'right' ? SEAT_YAW[3] : SEAT_YAW[2];
    // 淘汰者灰化
    if (slot.rig) {
      slot.rig.materials.forEach((m, i) => {
        m.color.setHex(slot.rig!.baseColors[i]);
        if (out) m.color.lerp(new THREE.Color(0x777777), 0.78);
      });
    }
  });
  for (const [seat, slot] of slots) {
    if (!seen.has(seat)) {
      slot.renderer.dispose();
      slot.canvas.remove();
      slots.delete(seat);
    }
  }
  // 创建/重排后立即绘制首帧，避免 rAF 被节流时角色空白
  const now = performance.now() / 1000;
  slots.forEach(slot => animateSlot(slot, now));
  if (!raf && !disposed) raf = requestAnimationFrame(tick);
}

/** 退出牌桌时释放 WebGL 资源。 */
export function clear3dFigures(): void {
  slots.forEach(slot => { slot.renderer.dispose(); slot.canvas.remove(); });
  slots.clear();
  layer?.remove();
  layer = null;
  hidePersona3d();
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}
