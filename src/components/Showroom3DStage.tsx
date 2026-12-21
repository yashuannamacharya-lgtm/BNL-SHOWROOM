import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  RotateCw,
  Disc,
  Crosshair,
  Sun,
  Power,
  Flame,
  Volume2,
  VolumeX,
  Palette,
  ChevronDown,
  ChevronUp,
  ZoomIn,
  ZoomOut,
  Upload,
  RotateCcw,
  Box,
} from 'lucide-react';
import { BACKDROPS, type BackdropId, type BikeModel, type BikeVariant } from '../data/bikes';
import { buildProceduralBike } from '../three/proceduralBike';
import { getCustomGlb, removeCustomGlb, saveCustomGlb } from '../utils/customGlbStore';

export type CameraPreset = 'hero' | 'front' | 'side' | 'rear' | 'top';

interface Showroom3DStageProps {
  bike: BikeModel;
  variantIdx: number;
  onSelectVariant: (idx: number) => void;
  backdrop: BackdropId;
  onChangeBackdrop: (bg: BackdropId) => void;
  spin360: boolean;
  onToggleSpin360: () => void;
  spinWheels: boolean;
  onToggleSpinWheels: () => void;
  engineRunning: boolean;
  onToggleEngine: () => void;
  isRevving: boolean;
  onStartRev: () => void;
  onEndRev: () => void;
  rpm: number;
  volume: number;
  muted: boolean;
  onChangeVolume: (v: number) => void;
  onToggleMute: () => void;
  audioLabel: string;
  cameraPresetTrigger: { preset: CameraPreset; seq: number } | null;
  onRequestPreset: (preset: CameraPreset) => void;
  brandFlagshipBike?: BikeModel;
  onOpenFlagship3D?: (bikeId: string) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createGridFloorTexture(
  baseHex: string,
  lineColor: string,
  accentRing: string | null
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = baseHex;
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = lineColor;
    g.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 512);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(512, i);
      g.stroke();
    }
    if (accentRing) {
      g.strokeStyle = accentRing;
      g.lineWidth = 3;
      g.strokeRect(12, 12, 488, 488);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(128, 128, 18, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0,0,0,0.88)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.42)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyDomeTexture(topHex: string, midHex: string, horizonHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, topHex);
    grad.addColorStop(0.45, midHex);
    grad.addColorStop(0.68, horizonHex);
    grad.addColorStop(1.0, '#050608');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeGroup(obj: THREE.Object3D): void {
  obj.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m && typeof m.dispose === 'function') m.dispose();
      });
    }
  });
}

function extractGlbWheelPivots(
  root: THREE.Group,
  bikeId: string
): { frontPivot: THREE.Group | null; rearPivot: THREE.Group | null } {
  const frontMeshes: THREE.Mesh[] = [];
  const rearMeshes: THREE.Mesh[] = [];
  const frontTireCenters: THREE.Vector3[] = [];
  const rearTireCenters: THREE.Vector3[] = [];
  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();
  const tmpSize = new THREE.Vector3();

  root.updateMatrixWorld(true);

  const hasAncestorMatching = (obj: THREE.Object3D, pattern: RegExp) => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (pattern.test(cur.name || '')) return true;
      cur = cur.parent;
    }
    return false;
  };

  // Pass 1: Locate exact front & rear tire centers first
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const matNames = mats.map((m) => (m && m.name ? m.name : '').toLowerCase());

    let isTire = false;
    if (bikeId.includes('h2r')) {
      isTire = matNames.some((n) => n.includes('tireh2r') || n.includes('treadh2r'));
    } else if (bikeId.includes('panigale-v4')) {
      isTire = hasAncestorMatching(mesh, /^v4r(20|4)(_|$)/i);
    } else if (bikeId.includes('bmw_s1000_rr') || bikeId.includes('m1000rr')) {
      isTire =
        hasAncestorMatching(mesh, /^(wheel_lf|wheel_lr)/i) &&
        matNames.some((n) => n.includes('bmw_m1krr_tyres'));
    } else if (bikeId.includes('suzuki_hayabusa') || bikeId.includes('hayabusa')) {
      isTire =
        hasAncestorMatching(mesh, /^(wheel_f_pivot|wheel_b_pivot|wheel_b_motion_pivot)/i) &&
        (mesh.name || '').toLowerCase().includes('tyres');
    } else if (bikeId.includes('yamaha_yzf_2021') || bikeId.includes('r1m')) {
      isTire =
        hasAncestorMatching(mesh, /^(wheel_lf|wheel_lr)/i) &&
        matNames.some((n) => n.includes('tyre'));
    }
    if (!isTire) return;

    tmpBox.setFromObject(mesh);
    tmpBox.getCenter(tmpCenter);
    if (tmpCenter.x > 0.15) {
      frontTireCenters.push(tmpCenter.clone());
    } else if (tmpCenter.x < -0.15) {
      rearTireCenters.push(tmpCenter.clone());
    }
  });

  const avgCenter = (list: THREE.Vector3[]) => {
    if (list.length === 0) return null;
    const out = new THREE.Vector3();
    list.forEach((c) => out.add(c));
    return out.divideScalar(list.length);
  };
  const frontRef = avgCenter(frontTireCenters);
  const rearRef = avgCenter(rearTireCenters);

  // Pass 2: Collect strictly wheel meshes anchored to each wheel center
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const matNames = mats.map((m) => (m && m.name ? m.name : '').toLowerCase());

    tmpBox.setFromObject(mesh);
    tmpBox.getCenter(tmpCenter);
    tmpBox.getSize(tmpSize);

    let isWheelMesh = false;

    if (bikeId.includes('h2r')) {
      const parentName = (mesh.parent?.name || mesh.name || '').toLowerCase();
      const isWheelCoreMat = matNames.some(
        (n) =>
          n.includes('tireh2r') ||
          n.includes('treadh2r') ||
          n.includes('velgh2r') ||
          n.includes('h2brckdisc')
      );
      const isWheelRimAccent =
        matNames.some((n) => n.includes('greenstripeh2r') || n.includes('silverh2')) &&
        /^(g-__556896|g-__557238|g-__557229)/.test(parentName);

      if ((isWheelCoreMat || isWheelRimAccent) && tmpSize.x < 0.72 && tmpSize.y < 0.72) {
        const ref = tmpCenter.x >= 0 ? frontRef : rearRef;
        if (ref) {
          const distXY = Math.hypot(tmpCenter.x - ref.x, tmpCenter.y - ref.y);
          isWheelMesh = distXY < (isWheelRimAccent ? 0.16 : 0.28);
        }
      }
    } else if (bikeId.includes('panigale-v4')) {
      isWheelMesh = hasAncestorMatching(mesh, /^v4r(20|12|17|4|13|16)(_|$)/i);
    } else if (bikeId.includes('bmw_s1000_rr') || bikeId.includes('m1000rr')) {
      isWheelMesh =
        hasAncestorMatching(mesh, /^(wheel_lf|wheel_lr)/i) &&
        tmpSize.x < 0.9 &&
        tmpSize.y < 0.9;
    } else if (bikeId.includes('suzuki_hayabusa') || bikeId.includes('hayabusa')) {
      isWheelMesh =
        hasAncestorMatching(mesh, /^(wheel_f_pivot|wheel_b_pivot|wheel_b_motion_pivot)/i) &&
        tmpSize.x < 0.9 &&
        tmpSize.y < 0.9;
    } else if (bikeId.includes('yamaha_yzf_2021') || bikeId.includes('r1m')) {
      isWheelMesh =
        hasAncestorMatching(mesh, /^(wheel_lf|wheel_lr)/i) &&
        tmpSize.x < 0.9 &&
        tmpSize.y < 0.9;
    }

    if (!isWheelMesh) return;
    if (tmpCenter.x > 0.15) {
      frontMeshes.push(mesh);
    } else if (tmpCenter.x < -0.15) {
      rearMeshes.push(mesh);
    }
  });

  const buildPivot = (meshes: THREE.Mesh[], refCenter: THREE.Vector3 | null) => {
    if (meshes.length === 0) return null;
    const center = refCenter ? refCenter.clone() : new THREE.Vector3();
    if (!refCenter) {
      meshes.forEach((m) => {
        tmpBox.setFromObject(m);
        center.add(tmpBox.getCenter(new THREE.Vector3()));
      });
      center.divideScalar(meshes.length);
    }
    root.worldToLocal(center);
    const pivot = new THREE.Group();
    pivot.position.copy(center);
    root.add(pivot);
    meshes.forEach((m) => pivot.attach(m));
    return pivot;
  };

  return {
    frontPivot: buildPivot(frontMeshes, frontRef),
    rearPivot: buildPivot(rearMeshes, rearRef),
  };
}

const NON_PAINT_MAT_REGEX =
  /(tire|tyre|tread|rubber|glass|screen|windshield|visor|headlight|taillight|light|lamp|led|bulb|mirror|chrome|disc|brake|rotor|caliper|chain|sprocket|exhaust|muffler|pipe|seat|saddle|leather|carbon|engine|motor|cylinder|fork|shock|spring|radiator|bolt|screw|nut|axle|stand|kick|plate|dash|gauge|speedo|cluster|grip|handlebar|lever)/i;
const PAINT_MAT_REGEX =
  /(paint|body|fairing|cowl|tank|panel|hull|carpaint|lacquer|gloss|shell|plastic|coat|primary|color|livery|fender|tail|nose|mask|aero|skirt|shroud|cover|metal_red|metal_blue|metal_white|metal_black)/i;

function applyGlbVariantLook(
  model: THREE.Object3D,
  bike: BikeModel,
  variant: BikeVariant,
  restoreOriginal = false
): void {
  const matMeshCount = new Map<string, number>();
  const matVolume = new Map<string, number>();
  const allMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();
  let totalMeshes = 0;

  model.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    totalMeshes += 1;
    tmpBox.setFromObject(mesh);
    tmpBox.getSize(tmpSize);
    const vol = Math.max(0.0001, tmpSize.x * tmpSize.y * tmpSize.z);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const mat = m as THREE.MeshStandardMaterial;
      if (!mat) return;
      if (!mat.userData.origSaved) {
        mat.userData.origSaved = true;
        mat.userData.origColor = mat.color ? mat.color.clone() : null;
        mat.userData.origMetalness = mat.metalness;
        mat.userData.origRoughness = mat.roughness;
        mat.userData.origMap = mat.map || null;
      }
      mat.envMapIntensity = 1.3;
      allMaterials.set(mat.uuid, mat);
      matMeshCount.set(mat.uuid, (matMeshCount.get(mat.uuid) || 0) + 1);
      matVolume.set(mat.uuid, (matVolume.get(mat.uuid) || 0) + vol);
    });
  });

  if (restoreOriginal || variant.isFactoryGlb) {
    allMaterials.forEach((mat) => {
      if (mat.userData.origColor && mat.color) {
        mat.color.copy(mat.userData.origColor);
      }
      if (typeof mat.userData.origMetalness === 'number') {
        mat.metalness = mat.userData.origMetalness;
      }
      if (typeof mat.userData.origRoughness === 'number') {
        mat.roughness = mat.userData.origRoughness;
      }
      if ('origMap' in mat.userData) {
        mat.map = mat.userData.origMap;
      }
      mat.needsUpdate = true;
    });
    return;
  }

  const isH2rBuiltIn = !model.userData.isCustomGlb && Boolean(bike.glbUrl?.includes('h2r.glb'));
  const isPanigaleBuiltIn =
    !model.userData.isCustomGlb && Boolean(bike.glbUrl?.includes('panigale-v4r.glb'));
  const isBmwBuiltIn =
    !model.userData.isCustomGlb && Boolean(bike.glbUrl?.includes('bmw_s1000_rr.glb'));
  const isHayabusaBuiltIn =
    !model.userData.isCustomGlb && Boolean(bike.glbUrl?.includes('suzuki_hayabusa.glb'));
  const isYamahaBuiltIn =
    !model.userData.isCustomGlb && Boolean(bike.glbUrl?.includes('yamaha_yzf_2021.glb'));

  if (isH2rBuiltIn) {
    allMaterials.forEach((mat) => {
      const nm = (mat.name || '').toLowerCase();
      if (nm.includes('silverh2') || nm.includes('blackglossh2r')) {
        if (mat.color) mat.color.set(variant.primary);
        mat.metalness = 0.36;
        mat.roughness = 0.24;
        mat.needsUpdate = true;
      } else if (nm.includes('greenstripeh2r')) {
        if (mat.color) mat.color.set(variant.frame);
        mat.metalness = 0.3;
        mat.roughness = 0.28;
        mat.needsUpdate = true;
      }
    });
    return;
  }

  if (isPanigaleBuiltIn) {
    allMaterials.forEach((mat) => {
      const nm = (mat.name || '').toLowerCase();
      const isDucatiPaint =
        nm === 'vt_liu' ||
        nm === 'vật liệu' ||
        (mat.userData.origColor &&
          mat.userData.origColor.r > 0.2 &&
          mat.userData.origColor.g < 0.08);
      if (isDucatiPaint && mat.color) {
        mat.color.set(variant.primary);
        mat.metalness = 0.35;
        mat.roughness = 0.24;
        mat.needsUpdate = true;
      }
    });
    return;
  }

  if (isBmwBuiltIn) {
    allMaterials.forEach((mat) => {
      const nm = (mat.name || '').toLowerCase();
      const isBmwPaint =
        nm === 'vehicle_generic_smallspecmap_primary' ||
        nm === 'bmw_m1krr_livery_primary' ||
        nm === 'vehicle_paint1';
      if (!isBmwPaint) return;
      if (mat.color) mat.color.set(variant.primary);
      mat.metalness = 0.38;
      mat.roughness = 0.24;
      if (nm === 'bmw_m1krr_livery_primary' && mat.userData.origMap) {
        mat.map = null;
      }
      mat.needsUpdate = true;
    });
    return;
  }

  if (isHayabusaBuiltIn) {
    allMaterials.forEach((mat) => {
      if (mat.userData.isHayabusaPaint) {
        if (mat.color) mat.color.set(variant.primary);
        mat.metalness = 0.52;
        mat.roughness = 0.2;
        if (mat.userData.origMap) mat.map = null;
        mat.needsUpdate = true;
      } else if (mat.userData.isHayabusaAccent) {
        if (mat.color) mat.color.set(variant.accent);
        mat.metalness = 0.85;
        mat.roughness = 0.22;
        if (mat.userData.origMap) mat.map = null;
        mat.needsUpdate = true;
      } else if (mat.userData.isHayabusaRim) {
        if (mat.color) mat.color.set(variant.wheelLip);
        mat.metalness = 0.88;
        mat.roughness = 0.2;
        if (mat.userData.origMap) mat.map = null;
        mat.needsUpdate = true;
      }
    });
    return;
  }

  if (isYamahaBuiltIn) {
    allMaterials.forEach((mat) => {
      const nm = (mat.name || '').toLowerCase();
      if (nm === 'material.004') {
        if (mat.color) mat.color.set(variant.primary);
        mat.metalness = 0.4;
        mat.roughness = 0.24;
        mat.needsUpdate = true;
      } else if (nm === 'material' || nm === 'gray56.001') {
        if (mat.color) mat.color.set(variant.accent);
        mat.metalness = 0.35;
        mat.roughness = 0.28;
        mat.needsUpdate = true;
      }
    });
    return;
  }

  // Generic smart bodywork recoloring for custom uploaded GLBs (BMW M 1000 RR, Hayabusa, Yamaha R1M, etc.)
  const meshNameByMat = new Map<string, string>();
  model.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const label = `${mesh.name || ''} ${mesh.parent?.name || ''}`;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (m) {
        meshNameByMat.set(m.uuid, `${meshNameByMat.get(m.uuid) || ''} ${label}`);
      }
    });
  });

  const paintTargets: THREE.MeshStandardMaterial[] = [];
  const candidates: Array<{ mat: THREE.MeshStandardMaterial; vol: number }> = [];

  allMaterials.forEach((mat) => {
    const combinedName = `${mat.name || ''} ${meshNameByMat.get(mat.uuid) || ''}`;
    if (mat.transparent && mat.opacity < 0.9) return;
    if (mat.emissive && mat.emissiveIntensity > 0.5 && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0.5) {
      return;
    }
    if (NON_PAINT_MAT_REGEX.test(combinedName)) return;

    if (PAINT_MAT_REGEX.test(combinedName)) {
      paintTargets.push(mat);
    } else {
      candidates.push({ mat, vol: matVolume.get(mat.uuid) || 0 });
    }
  });

  const finalTargets =
    paintTargets.length > 0
      ? paintTargets
      : candidates
          .sort((a, b) => b.vol - a.vol)
          .slice(0, Math.min(3, candidates.length))
          .map((c) => c.mat);

  const targetSet = new Set(finalTargets.map((m) => m.uuid));
  allMaterials.forEach((mat) => {
    const isTarget = targetSet.has(mat.uuid);
    if (!isTarget) {
      if (mat.userData.origColor && mat.color) mat.color.copy(mat.userData.origColor);
      if (typeof mat.userData.origMetalness === 'number') mat.metalness = mat.userData.origMetalness;
      if (typeof mat.userData.origRoughness === 'number') mat.roughness = mat.userData.origRoughness;
      if ('origMap' in mat.userData) mat.map = mat.userData.origMap;
      mat.needsUpdate = true;
      return;
    }

    if (mat.color) mat.color.set(variant.primary);
    mat.metalness = 0.38;
    mat.roughness = 0.24;
    // If material has a baked color texture and isn't a single whole-bike atlas, swap off map so chosen color shows vividly
    const shareRatio = (matMeshCount.get(mat.uuid) || 0) / Math.max(1, totalMeshes);
    if (mat.userData.origMap && shareRatio < 0.65) {
      mat.map = null;
    }
    mat.needsUpdate = true;
  });
}

export function Showroom3DStage({
  bike,
  variantIdx,
  onSelectVariant,
  backdrop,
  onChangeBackdrop,
  spin360,
  onToggleSpin360,
  spinWheels,
  onToggleSpinWheels,
  engineRunning,
  onToggleEngine,
  isRevving,
  onStartRev,
  onEndRev,
  rpm,
  volume,
  muted,
  onChangeVolume,
  onToggleMute,
  audioLabel,
  cameraPresetTrigger,
  onRequestPreset,
  brandFlagshipBike,
  onOpenFlagship3D,
}: Showroom3DStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelSourceLabel, setModelSourceLabel] = useState('3D GLB Studio Model');
  const [customGlbName, setCustomGlbName] = useState<string | null>(null);
  const [useCustomOriginalLook, setUseCustomOriginalLook] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);
  const [isDraggingGlb, setIsDraggingGlb] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [liveryDrawerOpen, setLiveryDrawerOpen] = useState(false);

  const stateRef = useRef({
    bike,
    variantIdx,
    backdrop,
    spin360,
    spinWheels,
    engineRunning,
    isRevving,
    rpm,
  });
  stateRef.current = {
    bike,
    variantIdx,
    backdrop,
    spin360,
    spinWheels,
    engineRunning,
    isRevving,
    rpm,
  };

  const apiRef = useRef<{
    loadBike: (b: BikeModel, v: BikeVariant) => void;
    applyVariant: (b: BikeModel, v: BikeVariant, restoreOriginal?: boolean) => void;
    setBackdrop: (bg: BackdropId) => void;
    setCameraPreset: (preset: CameraPreset) => void;
    zoomBy: (factor: number) => void;
  } | null>(null);

  const prevBikeIdRef = useRef<string | null>(null);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('Interactive 3D viewport is unavailable in this browser context.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'block w-full h-full outline-none touch-none';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Restoring viewport...');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06080c);
    scene.fog = new THREE.FogExp2(0x06080c, 0.042);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      60
    );
    camera.position.set(2.35, 1.14, 2.38);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.minDistance = 1.55;
    controls.maxDistance = 6.2;
    controls.minPolarAngle = 0.14;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(0, 0.56, 0);
    controls.update();

    // 3-Point Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x090b10, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.45);
    keyLight.position.set(4.5, 6.8, 3.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -2.6;
    keyLight.shadow.camera.right = 2.6;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -2.6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x39ff14, 1.35);
    rimLight.position.set(-4.2, 3.4, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x94a3b8, 0.9);
    fillLight.position.set(-3.5, 2.0, 3.2);
    scene.add(fillLight);

    // Showroom Floor, Turntable Plinth & Neon Green Rim
    const floorGroup = new THREE.Group();
    scene.add(floorGroup);

    const showroomBgGroup = new THREE.Group();
    scene.add(showroomBgGroup);

    const turntableGroup = new THREE.Group();
    scene.add(turntableGroup);

    const floorTexAtelier = createGridFloorTexture(
      '#090b10',
      'rgba(148,163,184,0.08)',
      'rgba(57,255,20,0.10)'
    );
    const floorTexPaddock = createGridFloorTexture(
      '#0d1016',
      'rgba(255,255,255,0.05)',
      'rgba(57,255,20,0.18)'
    );
    const floorTexStudio = createGridFloorTexture(
      '#171a22',
      'rgba(226,232,240,0.06)',
      'rgba(57,255,20,0.08)'
    );

    const floorMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: floorTexAtelier,
      roughness: 0.22,
      metalness: 0.25,
      clearcoat: 0.6,
      clearcoatRoughness: 0.22,
    });
    const floorMesh = new THREE.Mesh(new THREE.CircleGeometry(14, 72), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    floorGroup.add(floorMesh);

    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x10131a,
      roughness: 0.26,
      metalness: 0.72,
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.58, 0.026, 72), plinthMat);
    plinth.position.y = 0.013;
    plinth.receiveShadow = true;
    floorGroup.add(plinth);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.465, 1.5, 72), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.027;
    floorGroup.add(ring);

    const outerGlowMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.59, 1.62, 72), outerGlowMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.004;
    floorGroup.add(outerRing);

    const shadowTex = createRadialShadowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.25),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.028;
    floorGroup.add(contactShadow);

    const clearGroup = (grp: THREE.Group) => {
      while (grp.children.length > 0) {
        const ch = grp.children[0];
        grp.remove(ch);
        disposeGroup(ch);
      }
    };

    const buildBackdrop = (bgId: BackdropId) => {
      clearGroup(showroomBgGroup);
      if (bgId === 'studio') {
        scene.background = new THREE.Color(0x13161e);
        scene.fog = new THREE.FogExp2(0x13161e, 0.036);
        floorMat.map = floorTexStudio;
        floorMat.roughness = 0.34;
        floorMat.clearcoat = 0.32;
        floorMat.needsUpdate = true;
        plinthMat.color.setHex(0x171b24);
        ringMat.color.setHex(0x39ff14);
        outerGlowMat.color.setHex(0x4ade80);
        outerGlowMat.opacity = 0.22;
        hemi.color.setHex(0xf1f5f9);
        hemi.groundColor.setHex(0x18181b);
        hemi.intensity = 0.95;
        keyLight.color.setHex(0xffffff);
        keyLight.intensity = 2.65;
        rimLight.color.setHex(0x39ff14);
        rimLight.intensity = 1.15;
        renderer.toneMappingExposure = 1.12;

        const cyc = new THREE.Mesh(
          new THREE.CylinderGeometry(8.5, 8.5, 5.2, 48, 1, true, Math.PI * 0.55, Math.PI * 1.1),
          new THREE.MeshStandardMaterial({ color: 0x1b1f2a, roughness: 0.72, side: THREE.BackSide })
        );
        cyc.position.y = 2.55;
        showroomBgGroup.add(cyc);

        const softbox = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 0.06, 1.8),
          new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
        );
        softbox.position.set(0, 3.6, 0);
        showroomBgGroup.add(softbox);
        return;
      }

      if (bgId === 'sunset') {
        scene.background = new THREE.Color(0x0a0d12);
        scene.fog = new THREE.FogExp2(0x0d1216, 0.036);
        floorMat.map = floorTexAtelier;
        floorMat.roughness = 0.14;
        floorMat.clearcoat = 0.85;
        floorMat.needsUpdate = true;
        plinthMat.color.setHex(0x0e1318);
        ringMat.color.setHex(0x39ff14);
        outerGlowMat.color.setHex(0x10b981);
        outerGlowMat.opacity = 0.42;
        hemi.color.setHex(0x86efac);
        hemi.groundColor.setHex(0x050608);
        hemi.intensity = 0.78;
        keyLight.color.setHex(0xfef9c3);
        keyLight.intensity = 2.3;
        rimLight.color.setHex(0x39ff14);
        rimLight.intensity = 1.95;
        renderer.toneMappingExposure = 1.18;

        const domeTex = createSkyDomeTexture('#05070a', '#091a12', '#16a34a');
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(16, 36, 24),
          new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide, fog: false })
        );
        showroomBgGroup.add(dome);

        for (let i = -4; i <= 4; i++) {
          const ang = i * 0.24 - Math.PI * 0.65;
          const fin = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 3.6, 0.35),
            new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.4, metalness: 0.7 })
          );
          fin.position.set(Math.cos(ang) * 7.2, 1.8, Math.sin(ang) * 7.2);
          fin.lookAt(0, 1.8, 0);
          showroomBgGroup.add(fin);
        }
        return;
      }

      if (bgId === 'paddock') {
        scene.background = new THREE.Color(0x080a0f);
        scene.fog = new THREE.FogExp2(0x080a0f, 0.045);
        floorMat.map = floorTexPaddock;
        floorMat.roughness = 0.42;
        floorMat.clearcoat = 0.22;
        floorMat.needsUpdate = true;
        plinthMat.color.setHex(0x11151d);
        ringMat.color.setHex(0x39ff14);
        outerGlowMat.color.setHex(0xf8fafc);
        outerGlowMat.opacity = 0.25;
        hemi.color.setHex(0xe2e8f0);
        hemi.groundColor.setHex(0x06080c);
        hemi.intensity = 0.76;
        keyLight.color.setHex(0xfffbeb);
        keyLight.intensity = 2.45;
        rimLight.color.setHex(0x39ff14);
        rimLight.intensity = 1.6;
        renderer.toneMappingExposure = 1.15;

        const wall = new THREE.Mesh(
          new THREE.CylinderGeometry(7.2, 7.2, 4.2, 40, 1, true, Math.PI * 0.65, Math.PI * 0.9),
          new THREE.MeshStandardMaterial({
            color: 0x0d1118,
            roughness: 0.6,
            metalness: 0.35,
            side: THREE.BackSide,
          })
        );
        wall.position.y = 2.1;
        showroomBgGroup.add(wall);

        for (let i = -9; i <= 9; i++) {
          const ang = i * 0.16 - Math.PI * 0.75;
          const kerb = new THREE.Mesh(
            new THREE.BoxGeometry(0.45, 0.07, 0.26),
            new THREE.MeshStandardMaterial({
              color: i % 2 === 0 ? 0x39ff14 : 0x18181b,
              roughness: 0.45,
            })
          );
          kerb.position.set(Math.cos(ang) * 5.6, 0.035, Math.sin(ang) * 5.6);
          kerb.lookAt(0, 0.035, 0);
          showroomBgGroup.add(kerb);
        }
        return;
      }

      // Default: Carbon Atelier (Black + Neon Green Luxury)
      scene.background = new THREE.Color(0x06080c);
      scene.fog = new THREE.FogExp2(0x06080c, 0.042);
      floorMat.map = floorTexAtelier;
      floorMat.roughness = 0.22;
      floorMat.clearcoat = 0.62;
      floorMat.needsUpdate = true;
      plinthMat.color.setHex(0x10131a);
      ringMat.color.setHex(0x39ff14);
      outerGlowMat.color.setHex(0x22c55e);
      outerGlowMat.opacity = 0.28;
      hemi.color.setHex(0xdbeafe);
      hemi.groundColor.setHex(0x050608);
      hemi.intensity = 0.75;
      keyLight.color.setHex(0xfffbeb);
      keyLight.intensity = 2.45;
      rimLight.color.setHex(0x39ff14);
      rimLight.intensity = 1.45;
      renderer.toneMappingExposure = 1.15;

      // Subtle architectural overhead neon light bars
      [-2.2, 2.2].forEach((zPos) => {
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(3.8, 0.035, 0.045),
          new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.42 })
        );
        bar.position.set(0, 3.45, zPos);
        showroomBgGroup.add(bar);
      });
    };

    buildBackdrop(stateRef.current.backdrop);

    const gltfLoader = new GLTFLoader();
    let bikeRoot: THREE.Group | null = null;
    let wheelFront: THREE.Group | null = null;
    let wheelRear: THREE.Group | null = null;
    let loadSeq = 0;

    let cameraAnim: {
      startPos: THREE.Vector3;
      endPos: THREE.Vector3;
      startTarget: THREE.Vector3;
      endTarget: THREE.Vector3;
      progress: number;
    } | null = null;

    controls.addEventListener('start', () => {
      cameraAnim = null;
    });

    const loadBikeModel = async (targetBike: BikeModel, targetVariant: BikeVariant) => {
      const mySeq = ++loadSeq;
      if (bikeRoot) {
        turntableGroup.remove(bikeRoot);
        disposeGroup(bikeRoot);
        bikeRoot = null;
      }
      wheelFront = null;
      wheelRear = null;

      const customRecord = await getCustomGlb(targetBike.id);
      if (mySeq !== loadSeq) return;

      const glbUrlToLoad = customRecord
        ? URL.createObjectURL(new Blob([customRecord.data], { type: 'model/gltf-binary' }))
        : targetBike.glbUrl;

      setCustomGlbName(customRecord ? customRecord.fileName : null);

      if (glbUrlToLoad) {
        setModelLoading(true);
        try {
          const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
            gltfLoader.load(glbUrlToLoad, resolve, undefined, reject);
          });
          if (customRecord) URL.revokeObjectURL(glbUrlToLoad);
          if (mySeq !== loadSeq) return;

          const rawScene = gltf.scene;
          const toRemove: THREE.Object3D[] = [];
          rawScene.traverse((n) => {
            if ((n as THREE.Camera).isCamera || (n as THREE.Light).isLight) {
              toRemove.push(n);
            }
          });
          toRemove.forEach((n) => n.parent?.remove(n));

          // For the built-in Suzuki Hayabusa GLB, separate painted fairing panels, side accent panels,
          // and wheel rims from shared materials so two-tone combos (like Black & Gold) render vividly
          // without painting over chrome exhaust pipes, matte black plastics, or tires.
          if (!customRecord && targetBike.glbUrl?.includes('suzuki_hayabusa.glb')) {
            let sharedHayabusaPaintMat: THREE.MeshStandardMaterial | null = null;
            let sharedHayabusaAccentMat: THREE.MeshStandardMaterial | null = null;
            let sharedHayabusaRimMat: THREE.MeshStandardMaterial | null = null;
            rawScene.traverse((n) => {
              const mesh = n as THREE.Mesh;
              if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return;
              const nm = mesh.name || '';
              const mat = mesh.material as THREE.MeshStandardMaterial;
              if (/^(chassis_chassis|skinned_mesh_chassis)_material\.001/i.test(nm)) {
                if (!sharedHayabusaPaintMat) {
                  sharedHayabusaPaintMat = mat.clone();
                  sharedHayabusaPaintMat.userData.isHayabusaPaint = true;
                }
                mesh.material = sharedHayabusaPaintMat;
              } else if (/^detach_element_(fl|fr)_20_pivot_chassis_material\.001/i.test(nm)) {
                if (!sharedHayabusaAccentMat) {
                  sharedHayabusaAccentMat = mat.clone();
                  sharedHayabusaAccentMat.userData.isHayabusaAccent = true;
                }
                mesh.material = sharedHayabusaAccentMat;
              } else if (/^wheel_(f|b)_pivot_rims_material\.003/i.test(nm)) {
                if (!sharedHayabusaRimMat) {
                  sharedHayabusaRimMat = mat.clone();
                  sharedHayabusaRimMat.userData.isHayabusaRim = true;
                }
                mesh.material = sharedHayabusaRimMat;
              }
            });
          }

          const rawBox = new THREE.Box3();
          rawScene.traverse((n) => {
            const m = n as THREE.Mesh;
            if (m.isMesh) {
              m.castShadow = !isSoftwareGl;
              m.receiveShadow = !isSoftwareGl;
              rawBox.expandByObject(m);
            }
          });
          const rawSize = new THREE.Vector3();
          rawBox.getSize(rawSize);

          const wrapper = new THREE.Group();
          const orientGroup = new THREE.Group();
          if (customRecord) {
            orientGroup.rotation.y = rawSize.z > rawSize.x * 1.12 ? Math.PI / 2 : 0;
          } else {
            orientGroup.rotation.y = targetBike.glbRotateY || 0;
          }
          orientGroup.add(rawScene);
          wrapper.add(orientGroup);
          wrapper.updateMatrixWorld(true);

          const lengthSpan = Math.max(rawSize.x, rawSize.z) || 1;
          const scale = 2.08 / lengthSpan;
          orientGroup.scale.setScalar(scale);
          wrapper.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3();
          rawScene.traverse((n) => {
            if ((n as THREE.Mesh).isMesh) scaledBox.expandByObject(n);
          });
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          orientGroup.position.x -= center.x;
          orientGroup.position.z -= center.z;
          orientGroup.position.y -= scaledBox.min.y;
          wrapper.position.y = 0.026;
          wrapper.updateMatrixWorld(true);

          const pivots = extractGlbWheelPivots(wrapper, targetBike.glbUrl || targetBike.id);
          wheelFront = pivots.frontPivot;
          wheelRear = pivots.rearPivot;

          wrapper.userData.chassis = orientGroup;
          wrapper.userData.chassisBaseY = orientGroup.position.y;
          wrapper.userData.isGlb = true;
          wrapper.userData.isCustomGlb = Boolean(customRecord);
          if (customRecord) {
            setUseCustomOriginalLook(true);
            applyGlbVariantLook(wrapper, targetBike, targetVariant, true);
          } else {
            applyGlbVariantLook(wrapper, targetBike, targetVariant, false);
          }
          bikeRoot = wrapper;
          turntableGroup.add(bikeRoot);
          setModelSourceLabel(
            customRecord
              ? `Custom GLB (${customRecord.fileName}) · Drag to rotate · Scroll to zoom`
              : '3D GLB Studio Model · Drag to rotate · Scroll to zoom'
          );
          setModelLoading(false);
          return;
        } catch (err) {
          if (customRecord) URL.revokeObjectURL(glbUrlToLoad);
          if (mySeq !== loadSeq) return;
          console.warn('GLB load failed for', targetBike.id, err);
          setModelLoading(false);
          if (customRecord) {
            setImportError('Could not read that .glb file. Please verify it is a valid binary GLB.');
          }
        }
      }

      const built = buildProceduralBike(targetBike, targetVariant);
      built.root.position.y = 0.026;
      built.root.userData.chassisBaseY = 0;
      built.root.userData.isGlb = false;
      bikeRoot = built.root;
      wheelFront = built.frontWheel;
      wheelRear = built.rearWheel;
      turntableGroup.add(bikeRoot);
      setModelSourceLabel('Interactive 3D Showroom Model · Drag to rotate · Scroll to zoom');
    };

    const setCameraPreset = (preset: CameraPreset) => {
      const presets: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
        hero: { pos: [2.35, 1.14, 2.38], target: [0, 0.56, 0] },
        front: { pos: [2.95, 0.85, 0.02], target: [0, 0.58, 0] },
        side: { pos: [0.02, 0.78, 3.05], target: [0, 0.56, 0] },
        rear: { pos: [-2.85, 0.92, 0.02], target: [0, 0.58, 0] },
        top: { pos: [0.05, 3.45, 0.35], target: [0, 0.52, 0] },
      };
      const p = presets[preset] || presets.hero;
      if (reducedMotion) {
        camera.position.set(...p.pos);
        controls.target.set(...p.target);
        controls.update();
        cameraAnim = null;
        return;
      }
      cameraAnim = {
        startPos: camera.position.clone(),
        endPos: new THREE.Vector3(...p.pos),
        startTarget: controls.target.clone(),
        endTarget: new THREE.Vector3(...p.target),
        progress: 0,
      };
    };

    const zoomBy = (factor: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const len = offset.length();
      const nextLen = THREE.MathUtils.clamp(len * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };

    apiRef.current = {
      loadBike: loadBikeModel,
      applyVariant: (b, v, restoreOriginal = false) => {
        if (bikeRoot && bikeRoot.userData.isGlb) {
          applyGlbVariantLook(bikeRoot, b, v, restoreOriginal);
          return;
        }
        loadBikeModel(b, v);
      },
      setBackdrop: buildBackdrop,
      setCameraPreset,
      zoomBy,
    };

    const handleResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);
    handleResize();

    if (stateRef.current.bike.has3d) {
      loadBikeModel(stateRef.current.bike, stateRef.current.bike.variants[stateRef.current.variantIdx]);
      prevBikeIdRef.current = stateRef.current.bike.id;
    }

    let frameId = 0;
    let disposed = false;
    let wheelSpeed = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const st = stateRef.current;

      if (!st.bike.has3d) {
        frameId = window.setTimeout(tick, 220);
        return;
      }

      if (cameraAnim) {
        cameraAnim.progress = Math.min(1, cameraAnim.progress + dt * 2.8);
        const ease = 1 - Math.pow(1 - cameraAnim.progress, 3);
        camera.position.lerpVectors(cameraAnim.startPos, cameraAnim.endPos, ease);
        controls.target.lerpVectors(cameraAnim.startTarget, cameraAnim.endTarget, ease);
        if (cameraAnim.progress >= 1) cameraAnim = null;
      }

      if (st.spin360 && !reducedMotion) {
        turntableGroup.rotation.y += dt * 0.36;
      }

      let targetWheelSpeed = st.spinWheels ? 6.5 : 0;
      if (st.engineRunning) {
        const rpmRatio = Math.max(0, (st.rpm - st.bike.idleRpm) / (st.bike.redlineRpm - st.bike.idleRpm));
        if (st.isRevving || rpmRatio > 0.08) {
          targetWheelSpeed = Math.max(targetWheelSpeed, 4 + rpmRatio * 34);
        }
      }
      wheelSpeed += (targetWheelSpeed - wheelSpeed) * Math.min(1, dt * 6);
      if (wheelSpeed > 0.01 && !reducedMotion) {
        if (wheelFront) wheelFront.rotation.z -= wheelSpeed * dt;
        if (wheelRear) wheelRear.rotation.z -= wheelSpeed * dt;
      }

      if (bikeRoot && bikeRoot.userData.chassis) {
        const ch = bikeRoot.userData.chassis as THREE.Object3D;
        const baseY = (bikeRoot.userData.chassisBaseY as number) || 0;
        if (st.engineRunning && !reducedMotion) {
          const rpmRatio = Math.max(0, (st.rpm - st.bike.idleRpm) / (st.bike.redlineRpm - st.bike.idleRpm));
          const amp = st.isRevving ? 0.0022 + rpmRatio * 0.0038 : 0.0009;
          ch.position.y = baseY + Math.sin(now * 0.085) * amp;
          ch.rotation.z = Math.cos(now * 0.072) * amp * 1.4;
          ch.rotation.x = Math.sin(now * 0.095) * amp * 1.1;
        } else {
          ch.position.y = baseY;
          ch.rotation.z = 0;
          ch.rotation.x = 0;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      if (bikeRoot) disposeGroup(bikeRoot);
      disposeGroup(floorGroup);
      disposeGroup(showroomBgGroup);
      floorTexAtelier.dispose();
      floorTexPaddock.dispose();
      floorTexStudio.dispose();
      shadowTex.dispose();
      envTex.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // React to bike/variant changes
  useEffect(() => {
    if (!bike.has3d) return;
    const api = apiRef.current;
    if (!api) return;
    const variant = bike.variants[variantIdx] || bike.variants[0];
    if (prevBikeIdRef.current !== bike.id) {
      prevBikeIdRef.current = bike.id;
      setUseCustomOriginalLook(true);
      api.loadBike(bike, variant);
    } else {
      api.applyVariant(bike, variant, false);
    }
  }, [bike, variantIdx]);

  // React to backdrop changes
  useEffect(() => {
    apiRef.current?.setBackdrop(backdrop);
  }, [backdrop]);

  // React to external camera preset triggers
  useEffect(() => {
    if (cameraPresetTrigger) {
      apiRef.current?.setCameraPreset(cameraPresetTrigger.preset);
    }
  }, [cameraPresetTrigger]);

  const handleGlbFileImport = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
      setImportError('Please choose a .glb or .gltf 3D model file.');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      await saveCustomGlb(bike.id, file.name, buffer);
      const variant = bike.variants[variantIdx] || bike.variants[0];
      apiRef.current?.loadBike(bike, variant);
    } catch {
      setImportError('Failed to import that 3D model file.');
    }
  };

  const handleResetCustomGlb = async () => {
    setImportError(null);
    await removeCustomGlb(bike.id);
    setCustomGlbName(null);
    const variant = bike.variants[variantIdx] || bike.variants[0];
    apiRef.current?.loadBike(bike, variant);
  };

  const rpmPct = Math.max(0, Math.min(100, (rpm / bike.redlineRpm) * 100));
  const rpmRounded = Math.round(rpm / 50) * 50;
  const activeBackdropObj = BACKDROPS.find((b) => b.id === backdrop) || BACKDROPS[0];

  return (
    <div
      onDragOver={(e) => {
        if (bike.has3d && e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDraggingGlb(true);
        }
      }}
      onDragLeave={() => setIsDraggingGlb(false)}
      onDrop={(e) => {
        if (!bike.has3d) return;
        e.preventDefault();
        setIsDraggingGlb(false);
        handleGlbFileImport(e.dataTransfer.files?.[0]);
      }}
      className="relative w-full h-[430px] sm:h-[520px] lg:h-[600px] rounded-2xl overflow-hidden border border-zinc-800 bg-[#06080c]"
    >
      {/* Hidden GLB File Input */}
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        className="sr-only"
        aria-label="Import 3D GLB motorcycle model"
        onChange={(e) => {
          handleGlbFileImport(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Isolated WebGL Mount */}
      <div ref={mountRef} className="w-full h-full" />

      {isDraggingGlb && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/75 border-2 border-dashed border-[#39FF14] rounded-2xl">
          <div className="rounded-xl bg-[#090b10] border border-[#39FF14]/50 px-5 py-3 text-sm font-semibold text-[#39FF14]">
            Drop .GLB file to load onto {bike.shortName}
          </div>
        </div>
      )}

      {importError && (
        <div className="absolute top-16 left-4 z-20 rounded-lg border border-red-500/40 bg-red-950/90 px-3 py-1.5 text-xs text-red-200">
          {importError}
        </div>
      )}

      {/* Fallback when WebGL unavailable */}
      {webglError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#07090d] p-6 text-center">
          {bike.image && (
            <img
              src={bike.image}
              alt={bike.name}
              referrerPolicy="no-referrer"
              className="mb-4 max-h-64 rounded-xl object-cover border border-zinc-800"
            />
          )}
          <p className="text-sm font-medium text-zinc-200">{bike.name}</p>
          <p className="mt-1 text-xs text-zinc-400">{webglError}</p>
        </div>
      )}

      {/* Studio Photo Showcase Overlay for Photo-Only Models */}
      {!bike.has3d && (
        <div className="absolute inset-0 z-[15] flex flex-col justify-between bg-[#06080c]">
          {bike.image && (
            <img
              src={bike.image}
              alt={`${bike.name} studio photograph`}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#06080c] via-transparent to-[#06080c]/60" />

          {/* Top Bar: Studio Photo Label + Engine Tachometer */}
          <div className="relative flex items-start justify-between gap-4 p-4">
            <div className="flex flex-col gap-1.5">
              <div className="inline-flex items-center gap-2 rounded-lg bg-[#090b10]/90 border border-zinc-800 px-3 py-1.5 text-xs text-zinc-300">
                <span className="font-semibold text-white">{bike.name}</span>
                <span aria-hidden="true" className="text-zinc-600">
                  ·
                </span>
                <span className="font-mono-tabular text-[#39FF14]">{bike.priceFormatted}</span>
              </div>
              <span className="text-[11px] text-zinc-300 px-1">
                Studio Photo Showcase · {bike.series}
              </span>
            </div>

            {engineRunning && (
              <div className="w-44 rounded-lg bg-[#090b10]/92 border border-zinc-800 px-3 py-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#39FF14]">
                    {isRevving ? (rpmPct > 84 ? 'FULL PULL' : 'REVVING') : 'IDLE'}
                  </span>
                  <span className="font-mono-tabular text-zinc-200">
                    {rpmRounded.toLocaleString()} RPM
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${rpmPct.toFixed(1)}%`,
                      backgroundColor: rpmPct > 84 ? '#ef4444' : '#39FF14',
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom Bar: Flagship-only exhaust note + Jump to Brand's Flagship 3D Model */}
          <div className="relative p-3 sm:p-4 flex justify-center">
            <div className="w-full max-w-[820px] rounded-xl bg-[#090b10]/92 border border-zinc-800 px-3.5 py-2.5 shadow-2xl flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-zinc-300">
                Studio photo showcase · Exhaust audio is available on the flagship 3D model.
              </div>

              {brandFlagshipBike && onOpenFlagship3D && (
                <button
                  type="button"
                  onClick={() => onOpenFlagship3D(brandFlagshipBike.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#39FF14]/15 border border-[#39FF14] px-3 py-1.5 text-xs font-semibold text-[#39FF14] hover:bg-[#39FF14] hover:text-black transition-colors whitespace-nowrap shrink-0"
                >
                  <Box className="h-3.5 w-3.5" />
                  View {bike.maker} 3D &amp; Exhaust ({brandFlagshipBike.shortName})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top-Left Minimal Model Label (3D Mode) */}
      {bike.has3d && (
        <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-1.5">
          <div className="inline-flex items-center gap-2 rounded-lg bg-[#090b10]/90 border border-zinc-800 px-3 py-1.5 text-xs text-zinc-300">
            <span className="font-semibold text-white">{bike.name}</span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span className="font-mono-tabular text-[#39FF14]">{bike.priceFormatted}</span>
          </div>
          <span className="text-[11px] text-zinc-400 px-1">
            {modelLoading ? 'Loading 3D studio model…' : modelSourceLabel}
          </span>
        </div>
      )}

      {/* Top-Right Zoom & Tachometer HUD (3D Mode) */}
      {bike.has3d && (
        <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#090b10]/90 border border-zinc-800 p-1">
            <button
              type="button"
              onClick={() => apiRef.current?.zoomBy(0.84)}
              title="Zoom in"
              aria-label="Zoom in 3D model"
              className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-[#39FF14] transition-colors"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => apiRef.current?.zoomBy(1.18)}
              title="Zoom out"
              aria-label="Zoom out 3D model"
              className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-[#39FF14] transition-colors"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onRequestPreset('hero')}
              title="Reset camera angle"
              aria-label="Reset camera view"
              className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-[#39FF14] transition-colors"
            >
              <Crosshair className="h-4 w-4" />
            </button>
          </div>

          {engineRunning && (
            <div className="w-44 rounded-lg bg-[#090b10]/92 border border-zinc-800 px-3 py-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#39FF14]">
                  {isRevving ? (rpmPct > 84 ? 'FULL PULL' : 'REVVING') : 'IDLE'}
                </span>
                <span className="font-mono-tabular text-zinc-200">
                  {rpmRounded.toLocaleString()} RPM
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${rpmPct.toFixed(1)}%`,
                    backgroundColor: rpmPct > 84 ? '#ef4444' : '#39FF14',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock (3D Mode) */}
      {bike.has3d && (
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[calc(100%-24px)] max-w-[820px] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setControlsCollapsed((c) => !c)}
          className="mb-1.5 inline-flex items-center gap-1.5 rounded-md bg-[#090b10]/90 border border-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-[#39FF14] transition-colors"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" /> Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" /> Hide Controls
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="w-full rounded-xl bg-[#090b10]/92 border border-zinc-800 p-2.5 shadow-2xl">
            {/* Optional Livery / Angle / Backdrop Drawer */}
            {liveryDrawerOpen && (
              <div className="mb-2.5 pb-2.5 border-b border-zinc-800 grid gap-2.5 sm:grid-cols-3 text-xs">
                <div>
                  <div className="text-[11px] font-medium text-zinc-400 mb-1.5">Livery Finishes</div>
                  <div className="flex flex-wrap gap-1.5">
                    {customGlbName && (
                      <button
                        type="button"
                        onClick={() => {
                          setUseCustomOriginalLook(true);
                          const variant = bike.variants[variantIdx] || bike.variants[0];
                          apiRef.current?.applyVariant(bike, variant, true);
                        }}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] border transition-colors whitespace-nowrap shrink-0 ${
                          useCustomOriginalLook
                            ? 'border-[#39FF14] bg-[#39FF14]/10 text-[#39FF14]'
                            : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Original
                      </button>
                    )}
                    {bike.variants.map((v, idx) => (
                      <button
                        key={v.name}
                        type="button"
                        onClick={() => {
                          setUseCustomOriginalLook(false);
                          if (variantIdx === idx) {
                            apiRef.current?.applyVariant(bike, v, false);
                          } else {
                            onSelectVariant(idx);
                          }
                        }}
                        title={v.name}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] border transition-colors whitespace-nowrap shrink-0 ${
                          (!customGlbName || !useCustomOriginalLook) && variantIdx === idx
                            ? 'border-[#39FF14] bg-[#39FF14]/10 text-white'
                            : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/20"
                          style={{
                            background: v.name.includes('Black & Gold')
                              ? `linear-gradient(135deg, ${v.primary} 50%, ${v.accent} 50%)`
                              : v.primary,
                          }}
                        />
                        <span className="max-w-[95px] truncate">{v.name.split('/')[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-zinc-400 mb-1.5">Camera Angles</div>
                  <div className="flex flex-wrap gap-1">
                    {(['hero', 'front', 'side', 'rear', 'top'] as CameraPreset[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => onRequestPreset(p)}
                        className="rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-1 text-[11px] text-zinc-300 hover:border-[#39FF14]/60 hover:text-[#39FF14] transition-colors capitalize whitespace-nowrap shrink-0"
                      >
                        {p === 'hero' ? '3/4 Hero' : p}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-zinc-400 mb-1.5">Showroom Stage</div>
                  <div className="flex flex-wrap gap-1">
                    {BACKDROPS.map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => onChangeBackdrop(bg.id)}
                        className={`rounded-md border px-2 py-1 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                          backdrop === bg.id
                            ? 'border-[#39FF14] bg-[#39FF14]/10 text-[#39FF14]'
                            : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {bg.short}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Main Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSpin360}
                  aria-pressed={spin360}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    spin360
                      ? 'bg-[#39FF14] text-black'
                      : 'bg-zinc-900 text-zinc-200 border border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  360° Spin
                </button>

                <button
                  type="button"
                  onClick={onToggleSpinWheels}
                  aria-pressed={spinWheels}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    spinWheels
                      ? 'bg-[#39FF14]/20 text-[#39FF14] border border-[#39FF14]/50'
                      : 'bg-zinc-900 text-zinc-200 border border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <Disc className="h-3.5 w-3.5" />
                  Wheels
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const idx = BACKDROPS.findIndex((b) => b.id === backdrop);
                    onChangeBackdrop(BACKDROPS[(idx + 1) % BACKDROPS.length].id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sun className="h-3.5 w-3.5 text-zinc-400" />
                  {activeBackdropObj.short}
                </button>

                <div className="flex items-center gap-1 rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-1">
                  <span className="text-[11px] text-zinc-400 mr-0.5 hidden sm:inline">Color</span>
                  {customGlbName && (
                    <button
                      type="button"
                      onClick={() => {
                        setUseCustomOriginalLook(true);
                        const variant = bike.variants[variantIdx] || bike.variants[0];
                        apiRef.current?.applyVariant(bike, variant, true);
                      }}
                      title="Restore uploaded model's original textures and colors"
                      aria-pressed={useCustomOriginalLook}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium border transition-colors shrink-0 ${
                        useCustomOriginalLook
                          ? 'border-[#39FF14] bg-[#39FF14]/15 text-[#39FF14]'
                          : 'border-zinc-700 text-zinc-400 hover:text-white'
                      }`}
                    >
                      Orig
                    </button>
                  )}
                  {bike.variants.map((v, idx) => (
                    <button
                      key={v.name}
                      type="button"
                      onClick={() => {
                        setUseCustomOriginalLook(false);
                        if (variantIdx === idx) {
                          apiRef.current?.applyVariant(bike, v, false);
                        } else {
                          onSelectVariant(idx);
                        }
                      }}
                      title={v.name}
                      aria-label={`Select color: ${v.name}`}
                      aria-pressed={!useCustomOriginalLook && variantIdx === idx}
                      className={`h-4 w-4 rounded-full border transition-transform shrink-0 ${
                        (!customGlbName || !useCustomOriginalLook) && variantIdx === idx
                          ? 'border-[#39FF14] ring-2 ring-[#39FF14]/40 scale-110'
                          : 'border-white/25 hover:scale-105'
                      }`}
                      style={{
                        background: v.name.includes('Black & Gold')
                          ? `linear-gradient(135deg, ${v.primary} 50%, ${v.accent} 50%)`
                          : v.primary,
                      }}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => glbInputRef.current?.click()}
                  title={`Import a .glb 3D model for ${bike.shortName}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#39FF14]/60 hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import .GLB
                </button>

                {customGlbName && (
                  <button
                    type="button"
                    onClick={handleResetCustomGlb}
                    title={`Restore default 3D model (${customGlbName})`}
                    className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 border border-amber-500/40 px-2 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/10 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset 3D
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setLiveryDrawerOpen((o) => !o)}
                  aria-expanded={liveryDrawerOpen}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    liveryDrawerOpen
                      ? 'bg-zinc-800 text-[#39FF14] border border-[#39FF14]/40'
                      : 'bg-zinc-900 text-zinc-200 border border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  Studio Options
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleEngine}
                  aria-pressed={engineRunning}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    engineRunning
                      ? 'bg-red-600 text-white hover:bg-red-500'
                      : 'bg-[#39FF14] text-black hover:bg-[#4dff2b]'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {engineRunning ? 'Stop Engine' : 'Start Engine'}
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onStartRev();
                  }}
                  onPointerUp={onEndRev}
                  onPointerLeave={onEndRev}
                  onPointerCancel={onEndRev}
                  onKeyDown={(e) => {
                    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                      e.preventDefault();
                      onStartRev();
                    }
                  }}
                  onKeyUp={(e) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      onEndRev();
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors select-none whitespace-nowrap shrink-0 ${
                    isRevving
                      ? 'bg-amber-500 text-black'
                      : 'bg-zinc-800 text-zinc-100 border border-zinc-700 hover:border-[#39FF14]/60'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  Hold to Rev
                </button>

                <div className="hidden sm:flex items-center gap-1.5 rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-1">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                    className="text-zinc-300 hover:text-[#39FF14] transition-colors"
                  >
                    {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(volume * 100)}
                    onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
                    aria-label="Engine audio volume"
                    className="w-16 accent-[#39FF14] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-500 px-0.5">
              <span className="truncate">{audioLabel}</span>
              <span className="hidden sm:inline whitespace-nowrap shrink-0">
                Drag to rotate 360° · Scroll to zoom
              </span>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
