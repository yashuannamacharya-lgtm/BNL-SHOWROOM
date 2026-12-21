import * as THREE from 'three';
import type { BikeModel, BikeVariant } from '../data/bikes';

function createDashTexture(shortName: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#05080f';
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#39ff14';
    g.lineWidth = 3;
    g.strokeRect(4, 4, 248, 120);
    g.fillStyle = '#39ff14';
    g.font = 'bold 26px monospace';
    g.fillText('14,200 RPM', 18, 44);
    g.fillStyle = '#38bdf8';
    g.font = 'bold 20px sans-serif';
    g.fillText(shortName.toUpperCase(), 18, 80);
    g.fillStyle = '#e2e8f0';
    g.font = '14px monospace';
    g.fillText('RACE MODE · TC 2 · GEAR N', 18, 108);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addTube(
  parent: THREE.Object3D,
  pts: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  tubularSegments = 16,
  radialSegments = 10
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addExtrudedShape(
  parent: THREE.Object3D,
  pts2d: Array<[number, number]>,
  depth: number,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  bevel = 0.012
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(pts2d[0][0], pts2d[0][1]);
  for (let i = 1; i < pts2d.length; i++) {
    shape.lineTo(pts2d[i][0], pts2d[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -depth / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createSuperbikeWheel(
  radius: number,
  tireWidth: number,
  matTire: THREE.Material,
  matWheel: THREE.Material,
  matRimLip: THREE.Material,
  matMetal: THREE.Material,
  isFront: boolean
): THREE.Group {
  const wheel = new THREE.Group();
  const tubeRad = tireWidth * 0.44;
  const torusR = radius - tubeRad;

  const tire = new THREE.Mesh(new THREE.TorusGeometry(torusR, tubeRad, 22, 48), matTire);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  const rimBand = new THREE.Mesh(
    new THREE.CylinderGeometry(torusR - tubeRad * 0.45, torusR - tubeRad * 0.45, tireWidth * 0.72, 36, 1, true),
    matWheel
  );
  rimBand.rotation.x = Math.PI / 2;
  wheel.add(rimBand);

  const lipOffset = tireWidth * 0.34;
  [-lipOffset, lipOffset].forEach((z) => {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(torusR - tubeRad * 0.45, 0.008, 10, 44), matRimLip);
    lip.position.z = z;
    wheel.add(lip);
  });

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, tireWidth * 0.65, 20), matWheel);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);

  const spokeLen = torusR - tubeRad * 0.48 - 0.04;
  for (let i = 0; i < 5; i++) {
    const baseAngle = (i / 5) * Math.PI * 2;
    [-0.14, 0.14].forEach((split) => {
      const a = baseAngle + split;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(spokeLen, 0.014, 0.022), matWheel);
      spoke.position.set(
        Math.cos(a) * (0.04 + spokeLen * 0.5),
        Math.sin(a) * (0.04 + spokeLen * 0.5),
        0
      );
      spoke.rotation.z = a;
      spoke.castShadow = true;
      wheel.add(spoke);
    });
  }

  const discMat = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.9, roughness: 0.25 });
  const carrierMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });

  if (isFront) {
    [-0.072, 0.072].forEach((z) => {
      const disc = new THREE.Mesh(new THREE.RingGeometry(0.092, 0.156, 36), discMat);
      disc.position.z = z;
      disc.material.side = THREE.DoubleSide;
      wheel.add(disc);
      const carrier = new THREE.Mesh(new THREE.RingGeometry(0.052, 0.094, 24), carrierMat);
      carrier.position.z = z + (z > 0 ? 0.001 : -0.001);
      carrier.material.side = THREE.DoubleSide;
      wheel.add(carrier);
    });
  } else {
    const disc = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.125, 32), discMat);
    disc.position.z = 0.105;
    disc.material.side = THREE.DoubleSide;
    wheel.add(disc);
    const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.01, 24), matMetal);
    sprocket.rotation.x = Math.PI / 2;
    sprocket.position.z = -0.105;
    wheel.add(sprocket);
  }

  return wheel;
}

export function buildProceduralBike(bike: BikeModel, variant: BikeVariant): {
  root: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
} {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const wb = bike.wheelbaseFactor || 1.0;

  const matPaint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(variant.primary),
    metalness: 0.48,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
  });
  const matSecondary = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(variant.secondary),
    metalness: 0.35,
    roughness: 0.34,
    clearcoat: 0.55,
  });
  const matAccent = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(variant.accent),
    metalness: 0.4,
    roughness: 0.22,
    clearcoat: 0.8,
  });
  const matCarbon = new THREE.MeshPhysicalMaterial({
    color: 0x161922,
    metalness: 0.25,
    roughness: 0.36,
    clearcoat: 0.72,
    clearcoatRoughness: 0.18,
  });
  const matFrame = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant.frame),
    metalness: 0.65,
    roughness: 0.28,
  });
  const matEngineDark = new THREE.MeshStandardMaterial({
    color: 0x1e222b,
    metalness: 0.72,
    roughness: 0.42,
  });
  const matTitanium = new THREE.MeshStandardMaterial({
    color: 0x9c8974,
    metalness: 0.88,
    roughness: 0.26,
  });
  const matMetal = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.92,
    roughness: 0.18,
  });
  const matFork = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant.fork),
    metalness: 0.88,
    roughness: 0.16,
  });
  const matWheel = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant.wheel),
    metalness: 0.45,
    roughness: 0.32,
  });
  const matRimLip = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant.wheelLip),
    metalness: 0.4,
    roughness: 0.25,
  });
  const matCaliper = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant.caliper),
    metalness: 0.8,
    roughness: 0.24,
  });
  const matRubber = new THREE.MeshStandardMaterial({
    color: 0x141518,
    metalness: 0.04,
    roughness: 0.88,
  });
  const matSeat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant.seat),
    metalness: 0.05,
    roughness: 0.78,
  });
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.1,
    roughness: 0.08,
    transparent: true,
    opacity: 0.56,
    clearcoat: 1.0,
    side: THREE.DoubleSide,
  });
  const matHeadlight = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.25,
    roughness: 0.1,
  });
  const matTailLight = new THREE.MeshStandardMaterial({
    color: 0xff1e38,
    emissive: 0xe11d48,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });

  const frontX = 0.71 * wb;
  const frontY = 0.305;
  const rearX = -0.71 * wb;
  const rearY = 0.315;

  const frontWheel = createSuperbikeWheel(0.305, 0.125, matRubber, matWheel, matRimLip, matMetal, true);
  frontWheel.position.set(frontX, frontY, 0);
  root.add(frontWheel);

  const rearWheel = createSuperbikeWheel(0.315, 0.195, matRubber, matWheel, matRimLip, matMetal, false);
  rearWheel.position.set(rearX, rearY, 0);
  root.add(rearWheel);

  [-0.088, 0.088].forEach((z) => {
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.095, 0.044), matCaliper);
    cal.position.set(frontX - 0.115, frontY - 0.07, z);
    cal.rotation.z = 0.45;
    chassis.add(cal);
  });
  const rCal = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.06, 0.036), matCaliper);
  rCal.position.set(rearX + 0.09, rearY - 0.05, 0.105);
  chassis.add(rCal);

  const headX = 0.43 * wb;
  const headY = 0.89;
  [-0.098, 0.098].forEach((z) => {
    addTube(chassis, [[headX, headY, z], [frontX - 0.09, frontY + 0.2, z]], 0.025, matFork, 6, 12);
    addTube(chassis, [[frontX - 0.08, frontY + 0.23, z], [frontX, frontY, z]], 0.019, matMetal, 6, 12);
  });

  const fAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 14), matMetal);
  fAxle.rotation.x = Math.PI / 2;
  fAxle.position.set(frontX, frontY, 0);
  chassis.add(fAxle);

  const topClamp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.23), matEngineDark);
  topClamp.position.set(headX, headY, 0);
  topClamp.rotation.z = -0.42;
  chassis.add(topClamp);

  const fenderGeo = new THREE.CylinderGeometry(0.324, 0.324, 0.145, 24, 1, true, Math.PI - 0.85, 1.45);
  fenderGeo.rotateX(Math.PI / 2);
  const fenderMat = (bike.id === 'h2r' ? matCarbon : matPaint).clone();
  fenderMat.side = THREE.DoubleSide;
  const fender = new THREE.Mesh(fenderGeo, fenderMat);
  fender.rotation.z = -0.18;
  fender.position.set(frontX, frontY, 0);
  chassis.add(fender);

  [-1, 1].forEach((side) => {
    addTube(chassis, [[headX - 0.01, headY - 0.02, side * 0.09], [headX - 0.08, headY - 0.06, side * 0.27]], 0.012, matEngineDark, 4, 8);
    addTube(chassis, [[headX - 0.05, headY - 0.04, side * 0.17], [headX - 0.08, headY - 0.06, side * 0.285]], 0.016, matRubber, 4, 8);
    addTube(chassis, [[headX - 0.03, headY - 0.045, side * 0.18], [headX + 0.01, headY - 0.055, side * 0.27]], 0.0045, matMetal, 4, 6);
  });

  const dashMat = new THREE.MeshBasicMaterial({ map: createDashTexture(bike.shortName) });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.068, 0.125), dashMat);
  dash.position.set(headX + 0.08, headY + 0.04, 0);
  dash.rotation.z = 0.55;
  chassis.add(dash);

  const pivotX = -0.22;
  const pivotY = 0.41;

  if (bike.frameType === 'trellis') {
    const trellisNodes: Array<[[number, number, number], [number, number, number]]> = [
      [[headX - 0.02, headY - 0.06, 0.12], [0.15, 0.78, 0.135]],
      [[0.15, 0.78, 0.135], [-0.14, 0.66, 0.12]],
      [[-0.14, 0.66, 0.12], [pivotX, pivotY + 0.05, 0.11]],
      [[headX - 0.04, headY - 0.18, 0.11], [0.1, 0.6, 0.13]],
      [[0.1, 0.6, 0.13], [pivotX, pivotY + 0.05, 0.11]],
      [[0.15, 0.78, 0.135], [0.1, 0.6, 0.13]],
      [[0.1, 0.6, 0.13], [-0.14, 0.66, 0.12]],
    ];
    [-1, 1].forEach((side) => {
      trellisNodes.forEach(([a, b]) => {
        addTube(chassis, [[a[0], a[1], a[2] * side], [b[0], b[1], b[2] * side]], 0.013, matFrame, 4, 8);
      });
    });
  } else if (bike.frameType === 'ducati-front') {
    [-0.125, 0.125].forEach((z) => {
      addExtrudedShape(
        chassis,
        [
          [headX - 0.02, headY - 0.05],
          [0.06, 0.74],
          [-0.04, 0.56],
          [headX - 0.06, headY - 0.22],
        ],
        0.028,
        matFrame,
        [0, 0, z],
        [0, 0, 0],
        0.004
      );
    });
  } else {
    [-0.13, 0.13].forEach((z) => {
      addExtrudedShape(
        chassis,
        [
          [headX - 0.02, headY - 0.05],
          [0.04, 0.76],
          [-0.16, 0.6],
          [pivotX - 0.02, pivotY + 0.03],
          [pivotX + 0.04, pivotY - 0.02],
          [-0.1, 0.52],
          [0.08, 0.65],
          [headX - 0.05, headY - 0.2],
        ],
        0.03,
        matFrame,
        [0, 0, z],
        [0, 0, 0],
        0.004
      );
    });
  }

  [-0.085, 0.085].forEach((z) => {
    addTube(chassis, [[pivotX, pivotY + 0.18, z], [-0.62, 0.85, z * 0.7]], 0.012, matFrame, 4, 8);
    addTube(chassis, [[pivotX, pivotY + 0.06, z], [-0.58, 0.83, z * 0.7]], 0.011, matFrame, 4, 8);
  });

  if (bike.swingarm === 'single') {
    addExtrudedShape(
      chassis,
      [
        [pivotX + 0.04, pivotY + 0.06],
        [pivotX - 0.16, pivotY + 0.05],
        [rearX + 0.04, rearY + 0.045],
        [rearX - 0.02, rearY - 0.04],
        [pivotX - 0.06, pivotY - 0.05],
      ],
      0.055,
      matEngineDark,
      [0, 0, -0.125],
      [0, 0, 0],
      0.008
    );
  } else {
    [-0.12, 0.12].forEach((z) => {
      addExtrudedShape(
        chassis,
        [
          [pivotX + 0.03, pivotY + 0.05],
          [rearX + 0.02, rearY + 0.035],
          [rearX - 0.02, rearY - 0.03],
          [pivotX + 0.02, pivotY - 0.045],
        ],
        0.03,
        matEngineDark,
        [0, 0, z],
        [0, 0, 0],
        0.004
      );
    });
  }

  const rAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.27, 14), matMetal);
  rAxle.rotation.x = Math.PI / 2;
  rAxle.position.set(rearX, rearY, 0);
  chassis.add(rAxle);
  addTube(chassis, [[pivotX + 0.08, pivotY + 0.03, -0.105], [rearX, rearY + 0.105, -0.105]], 0.006, matMetal, 6, 6);
  addTube(chassis, [[pivotX + 0.08, pivotY - 0.04, -0.105], [rearX, rearY - 0.105, -0.105]], 0.006, matMetal, 6, 6);

  addTube(
    chassis,
    [[pivotX + 0.04, pivotY + 0.16, 0], [pivotX - 0.06, pivotY + 0.02, 0]],
    0.024,
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.4 }),
    6,
    12
  );

  const huggerGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.18, 20, 1, true, Math.PI - 0.15, 1.15);
  huggerGeo.rotateX(Math.PI / 2);
  const huggerMat = matCarbon.clone();
  huggerMat.side = THREE.DoubleSide;
  const hugger = new THREE.Mesh(huggerGeo, huggerMat);
  hugger.position.set(rearX, rearY, 0);
  chassis.add(hugger);

  const crankcase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.25, 0.26), matEngineDark);
  crankcase.position.set(0.04, 0.38, 0);
  crankcase.castShadow = true;
  chassis.add(crankcase);

  const cylBlock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.27), matEngineDark);
  cylBlock.position.set(0.14, 0.54, 0);
  cylBlock.rotation.z = -0.35;
  chassis.add(cylBlock);

  const clutchMat = bike.id === 'panigale-v4r' ? matCarbon : matEngineDark;
  const clutch = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 20), clutchMat);
  clutch.rotation.x = Math.PI / 2;
  clutch.position.set(-0.04, 0.38, 0.145);
  chassis.add(clutch);

  const rad = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.26, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.45 })
  );
  rad.position.set(0.36 * wb, 0.5, 0);
  rad.rotation.z = -0.26;
  chassis.add(rad);

  [-0.085, -0.028, 0.028, 0.085].forEach((zOff) => {
    addTube(
      chassis,
      [
        [0.24, 0.53, zOff],
        [0.32, 0.42, zOff * 0.9],
        [0.27, 0.23, zOff * 0.75],
        [0.02, 0.19, zOff * 0.35],
      ],
      0.017,
      matTitanium,
      14,
      10
    );
  });

  const catBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.15), matTitanium);
  catBox.position.set(-0.1, 0.21, 0);
  chassis.add(catBox);

  if (bike.exhaustType === 'twin-hayabusa') {
    [-0.175, 0.175].forEach((z) => {
      addTube(chassis, [[-0.2, 0.22, z * 0.6], [-0.4, 0.29, z]], 0.022, matMetal, 8, 10);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.038, 0.44, 16), matMetal);
      can.rotation.z = -1.24;
      can.position.set(-0.58, 0.39, z);
      can.castShadow = true;
      chassis.add(can);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.06, 16), matEngineDark);
      tip.rotation.z = -1.24;
      tip.position.set(-0.79, 0.47, z);
      chassis.add(tip);
    });
  } else if (bike.exhaustType === 'ducati-under') {
    [-0.085, 0.085].forEach((z) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.22, 14), matTitanium);
      pipe.rotation.z = 1.48;
      pipe.position.set(-0.28, 0.2, z);
      chassis.add(pipe);
    });
  } else if (bike.exhaustType === 'h2r-megaphone') {
    addTube(chassis, [[-0.2, 0.21, 0.1], [-0.36, 0.28, 0.165]], 0.024, matTitanium, 8, 10);
    const mega = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.032, 0.38, 16), matCarbon);
    mega.rotation.z = -1.08;
    mega.position.set(-0.5, 0.4, 0.18);
    mega.castShadow = true;
    chassis.add(mega);
  } else {
    addTube(chassis, [[-0.2, 0.21, 0.09], [-0.35, 0.28, 0.155]], 0.022, matTitanium, 8, 10);
    const gpCan = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.034, 0.36, 16), matTitanium);
    gpCan.rotation.z = -1.04;
    gpCan.position.set(-0.48, 0.4, 0.165);
    gpCan.castShadow = true;
    chassis.add(gpCan);
    const gpTip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.055, 16), matCarbon);
    gpTip.rotation.z = -1.04;
    gpTip.position.set(-0.64, 0.49, 0.165);
    chassis.add(gpTip);
  }

  addExtrudedShape(
    chassis,
    [
      [-0.16, 0.74],
      [-0.08, 0.9],
      [0.14, 0.97],
      [0.32, 0.92],
      [0.34, 0.78],
      [0.06, 0.72],
    ],
    0.28,
    matPaint,
    [0, 0, 0],
    [0, 0, 0],
    0.042
  );

  const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.044, 0.014, 18), matMetal);
  fuelCap.position.set(0.14, 1.005, 0);
  fuelCap.rotation.z = -0.15;
  chassis.add(fuelCap);

  [-0.16, 0.16].forEach((z) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.075, 0.014), matRubber);
    pad.position.set(0.01, 0.84, z);
    pad.rotation.z = 0.22;
    chassis.add(pad);
  });

  addExtrudedShape(
    chassis,
    [
      [-0.42, 0.8],
      [-0.4, 0.84],
      [-0.13, 0.79],
      [-0.14, 0.73],
    ],
    0.2,
    matSeat,
    [0, 0, 0],
    [0, 0, 0],
    0.018
  );

  if (bike.id === 'hayabusa') {
    addExtrudedShape(
      chassis,
      [
        [-0.84, 0.84],
        [-0.78, 0.97],
        [-0.56, 1.01],
        [-0.42, 0.85],
        [-0.44, 0.76],
        [-0.78, 0.78],
      ],
      0.22,
      matPaint,
      [0, 0, 0],
      [0, 0, 0],
      0.038
    );
  } else {
    addExtrudedShape(
      chassis,
      [
        [-0.86, 0.96],
        [-0.64, 0.97],
        [-0.41, 0.84],
        [-0.43, 0.75],
        [-0.76, 0.85],
      ],
      0.19,
      matPaint,
      [0, 0, 0],
      [0, 0, 0],
      0.022
    );
  }

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.12), matTailLight);
  tailLight.position.set(-0.85, 0.91, 0);
  tailLight.rotation.z = 0.35;
  chassis.add(tailLight);

  if (bike.id !== 'h2r') {
    addTube(chassis, [[-0.78, 0.84, 0], [-0.92, 0.68, 0]], 0.008, matEngineDark, 4, 6);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.09, 0.13), matEngineDark);
    plate.position.set(-0.92, 0.66, 0);
    plate.rotation.z = 0.52;
    chassis.add(plate);
  }

  const noseX = 0.66 * wb;
  addExtrudedShape(
    chassis,
    [
      [0.3, 0.88],
      [0.45, 0.99],
      [noseX, 0.88],
      [noseX + 0.05, 0.77],
      [0.46, 0.7],
      [0.28, 0.74],
    ],
    0.31,
    matPaint,
    [0, 0, 0],
    [0, 0, 0],
    0.032
  );

  [-0.165, 0.165].forEach((z) => {
    addExtrudedShape(
      chassis,
      [
        [0.54 * wb, 0.76],
        [0.36 * wb, 0.74],
        [0.08, 0.72],
        [-0.1, 0.5],
        [0.02, 0.25],
        [0.34, 0.24],
        [0.49 * wb, 0.52],
      ],
      0.034,
      matPaint,
      [0, 0, z],
      [0, 0, 0],
      0.014
    );
    addExtrudedShape(
      chassis,
      [
        [0.42 * wb, 0.55],
        [0.12, 0.56],
        [0.01, 0.27],
        [0.32, 0.26],
      ],
      0.022,
      matSecondary,
      [0, 0, z * 1.04],
      [0, 0, 0],
      0.006
    );
    addExtrudedShape(
      chassis,
      [
        [0.46 * wb, 0.66],
        [0.18, 0.62],
        [0.14, 0.58],
        [0.45 * wb, 0.61],
      ],
      0.015,
      matAccent,
      [0, 0, z * 1.08],
      [0, 0, 0],
      0.003
    );
  });

  const belly = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.24), matSecondary);
  belly.position.set(0.16, 0.21, 0);
  chassis.add(belly);

  const screenGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.34, 20, 1, true, -0.78, 1.56);
  screenGeo.rotateY(Math.PI / 2);
  screenGeo.rotateZ(0.82);
  const windscreen = new THREE.Mesh(screenGeo, matGlass);
  windscreen.position.set(0.45 * wb, 0.99, 0);
  chassis.add(windscreen);

  if (bike.noseType === 'hayabusa' || bike.noseType === 'gsxr') {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.1), matHeadlight);
    hl.position.set(noseX + 0.04, 0.83, 0);
    hl.rotation.z = -0.35;
    chassis.add(hl);
    [-0.1, 0.1].forEach((z) => {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.05), matHeadlight);
      drl.position.set(noseX + 0.01, 0.86, z);
      drl.rotation.y = z > 0 ? -0.35 : 0.35;
      chassis.add(drl);
    });
  } else if (bike.noseType === 'h2r') {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.065, 0.16), matEngineDark);
    intake.position.set(noseX + 0.04, 0.82, 0);
    chassis.add(intake);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.24), matAccent);
    brow.position.set(noseX + 0.03, 0.86, 0);
    chassis.add(brow);
    addTube(chassis, [[noseX - 0.04, 0.8, -0.15], [0.22, 0.64, -0.18]], 0.034, matCarbon, 10, 10);
  } else if (bike.noseType === 'r1m') {
    const ramAir = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 16), matEngineDark);
    ramAir.rotation.z = Math.PI / 2;
    ramAir.position.set(noseX + 0.04, 0.83, 0);
    chassis.add(ramAir);
    [-0.095, 0.095].forEach((z) => {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.08), matHeadlight);
      drl.position.set(noseX + 0.02, 0.85, z);
      drl.rotation.y = z > 0 ? -0.3 : 0.3;
      chassis.add(drl);
    });
  } else {
    const ram = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.085), matEngineDark);
    ram.position.set(noseX + 0.045, 0.82, 0);
    chassis.add(ram);
    [-0.088, 0.088].forEach((z) => {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.026, 0.085), matHeadlight);
      eye.position.set(noseX + 0.025, 0.835, z);
      eye.rotation.y = z > 0 ? -0.28 : 0.28;
      eye.rotation.z = -0.18;
      chassis.add(eye);
    });
  }

  if (bike.id !== 'h2r') {
    [-1, 1].forEach((side) => {
      addTube(chassis, [[0.5 * wb, 0.96, side * 0.14], [0.52 * wb, 1.05, side * 0.27]], 0.008, matEngineDark, 4, 8);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.048, 0.1), matEngineDark);
      mir.position.set(0.51 * wb, 1.06, side * 0.3);
      mir.rotation.y = side * -0.22;
      chassis.add(mir);
    });
  }

  if (bike.winglets === 'h2r-double') {
    [-1, 1].forEach((side) => {
      addExtrudedShape(
        chassis,
        [
          [0.52 * wb, 0.98],
          [0.4 * wb, 1.03],
          [0.36 * wb, 1.01],
          [0.48 * wb, 0.95],
        ],
        0.16,
        matCarbon,
        [0, 0.02, side * 0.23],
        [side * -0.22, side * -0.25, 0],
        0.003
      );
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.14), matCarbon);
      wing.position.set(0.45 * wb, 0.74, side * 0.235);
      wing.rotation.x = side * -0.18;
      wing.rotation.z = 0.08;
      wing.castShadow = true;
      chassis.add(wing);
    });
  } else if (bike.winglets === 'biplane') {
    [-1, 1].forEach((side) => {
      [0.77, 0.7].forEach((yPos, tier) => {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15 - tier * 0.02, 0.012, 0.14), matCarbon);
        blade.position.set(0.45 * wb, yPos, side * 0.225);
        blade.rotation.y = side * 0.2;
        blade.rotation.z = 0.08;
        blade.castShadow = true;
        chassis.add(blade);
      });
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.095, 0.009), matCarbon);
      endplate.position.set(0.45 * wb, 0.735, side * 0.292);
      chassis.add(endplate);
    });
  } else if (bike.winglets === 'bmw-m') {
    [-1, 1].forEach((side) => {
      const mWing = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.015, 0.18), matCarbon);
      mWing.position.set(0.48 * wb, 0.76, side * 0.245);
      mWing.rotation.y = side * 0.26;
      mWing.rotation.x = side * -0.12;
      mWing.castShadow = true;
      chassis.add(mWing);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.055, 0.009), matCarbon);
      fin.position.set(0.46 * wb, 0.77, side * 0.328);
      chassis.add(fin);
    });
  } else if (bike.winglets === 'honda-tri') {
    [-1, 1].forEach((side) => {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.045), matPaint);
      housing.position.set(0.43 * wb, 0.72, side * 0.205);
      chassis.add(housing);
      [-0.028, 0, 0.028].forEach((yOff) => {
        const vane = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.009, 0.04), matCarbon);
        vane.position.set(0.43 * wb, 0.72 + yOff, side * 0.215);
        chassis.add(vane);
      });
    });
  }

  addTube(chassis, [[-0.14, 0.24, -0.11], [-0.22, 0.03, -0.22]], 0.009, matEngineDark, 4, 8);
  root.userData.chassis = chassis;

  return { root, frontWheel, rearWheel };
}
