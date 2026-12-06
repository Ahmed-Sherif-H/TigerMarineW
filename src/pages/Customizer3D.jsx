import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import { useModels } from '../context/ModelsContext';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import Customizer3DHud from '../components/Customizer3DHud';
import StudioLookPanel from '../components/StudioLookPanel';
import {
  STUDIO_BACKGROUND,
  addReferenceGround,
  addReferenceLights,
  applyReferenceRenderer,
  loadStudioHdri,
  markShadowReady,
} from '../lib/referenceStudio';
import { DEFAULT_STUDIO_LOOK, applyStudioLook, loadStudioLook, saveStudioLook } from '../lib/studioLook';
import { getStudioColorHex } from '../data/customizerColorMap';
import { INFINITY_280_3D } from '../data/customizer3DBoats';

const GOLD = '#C4A36A';

const SLOT_ON_HULL = {
  fiberglass: { u: 0.62, v: 0.78, w: 0.72 },
  sideFender: { u: 0.92, v: 0.48, w: 0.42 },
  deckFloor: { u: 0.70, v: 0.16, w: 0.78 },
  tube: { u: 0.22, v: 0.28, w: 0.82 },
  tubeDecoration: { u: 0.18, v: 0.58, w: 0.60 },
  upholestry: { u: 0.38, v: 0.82, w: 0.55 },
};

function ancestorHas(obj, test) {
  let current = obj;
  while (current) {
    if (test(String(current.name || ''))) return true;
    current = current.parent;
  }
  return false;
}

function partFromPrefixedName(name) {
  const match = String(name || '').match(/^tm_(fiberglass|deckFloor|sideFender|tubeDecoration|tube|upholestry)_/i);
  return match ? match[1] : null;
}

function partForMaterialName(name, partMatch = {}) {
  const n = String(name || '').trim();
  return partFromPrefixedName(n) || Object.keys(partMatch).find((key) => partMatch[key].test(n)) || null;
}

function partForMesh(obj, mat, boat) {
  const prefixed = partFromPrefixedName(mat?.name);
  if (prefixed) return prefixed;
  if (boat.partMode === 'hierarchy') {
    const matName = String(mat?.name || '');
    if (ancestorHas(obj, (name) => /inflation|valve|diaphragm|b16549/i.test(name))) return null;
    if (ancestorHas(obj, (name) => /^fender$/i.test(name))) return 'sideFender';
    if (ancestorHas(obj, (name) => /^tube$/i.test(name))) {
      if (/ligth\s*gray|light\s*gray/i.test(matName)) return 'tube';
      if (/black plastic/i.test(matName)) return 'tubeDecoration';
      return 'tube';
    }
    if (ancestorHas(obj, (name) => /upholst/i.test(name)) || /cushion/i.test(matName)) return 'upholestry';
    if (ancestorHas(obj, (name) => /teak flooring/i.test(name)) || /teak/i.test(matName)) return 'deckFloor';
    if (ancestorHas(obj, (name) => /^hull$/i.test(name)) || /offwhite/i.test(matName)) return 'fiberglass';
    return null;
  }
  return partForMaterialName(mat?.name, boat.partMatch);
}

function wrapAngle(rad) {
  const tau = Math.PI * 2;
  return ((rad % tau) + tau) % tau;
}

function shortestDelta(from, to) {
  let d = wrapAngle(to) - wrapAngle(from);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function forwardDelta(from, to) {
  const delta = wrapAngle(to - from);
  return delta < 0.03 ? 0 : delta;
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function attachOnHull(key, box) {
  const slot = SLOT_ON_HULL[key] || { u: 0.5, v: 0.5, w: 0.5 };
  const size = box.getSize(new THREE.Vector3());
  return new THREE.Vector3(
    box.min.x + size.x * slot.u,
    box.min.y + size.y * slot.v,
    box.min.z + size.z * slot.w
  );
}

function frameCamera(camera, controls, object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * Math.max(camera.aspect, 0.35));
  const dist = Math.max(
    (size.y * 1.08) / Math.tan(vFov * 0.5),
    (Math.max(size.x, size.z) * 0.88) / Math.tan(hFov * 0.5),
    0.8
  );
  const dir = new THREE.Vector3(0.78, 0.16, 1).normalize();
  camera.position.copy(center).addScaledVector(dir, dist);
  camera.near = Math.max(dist / 180, 0.02);
  camera.far = dist * 22;
  camera.updateProjectionMatrix();
  controls.target.copy(center);
  controls.target.y -= size.y * 0.14;
  controls.minDistance = dist * 0.82;
  controls.maxDistance = dist * 2.2;
  controls.update();
}

function prepareMaterial(mat, boat) {
  if (!mat) return;
  mat.side = boat?.performance?.doubleSide === false ? THREE.FrontSide : THREE.DoubleSide;
  mat.envMapIntensity = 0.42;
  if ('roughness' in mat) mat.roughness = Math.max(Number(mat.roughness) || 0, 0.38);
  if ('metalness' in mat && Number(mat.metalness) > 0.85) mat.metalness = 0.58;
  if ('transmission' in mat && Number(mat.transmission) > 0 && !/glass|wind|plexy/i.test(mat.name || '')) {
    mat.transmission = 0;
  }
  mat.needsUpdate = true;
}

function finishColorableMaterial(mat) {
  if ('roughness' in mat) mat.roughness = Math.max(Number(mat.roughness) || 0, 0.58);
  if ('metalness' in mat) mat.metalness = Math.min(Number(mat.metalness) || 0, 0.08);
  mat.envMapIntensity = 0.28;
}

function makeGeomFromPacked(positions, normals) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length) geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  else geom.computeVertexNormals();
  return geom;
}

function splitMeshByBowX(mesh, bowStart) {
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const pos = src.getAttribute('position');
  const nrm = src.getAttribute('normal');
  if (!pos) return null;
  mesh.updateWorldMatrix(true, false);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const w0 = new THREE.Vector3();
  const w1 = new THREE.Vector3();
  const w2 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const bowP = [];
  const restP = [];
  const bowN = [];
  const restN = [];
  for (let i = 0; i < pos.count; i += 3) {
    v0.fromBufferAttribute(pos, i);
    v1.fromBufferAttribute(pos, i + 1);
    v2.fromBufferAttribute(pos, i + 2);
    w0.copy(v0);
    w1.copy(v1);
    w2.copy(v2);
    mesh.localToWorld(w0);
    mesh.localToWorld(w1);
    mesh.localToWorld(w2);
    const toBow = Math.max(w0.x, w1.x, w2.x) >= bowStart;
    const p = toBow ? bowP : restP;
    const n = toBow ? bowN : restN;
    p.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
    if (nrm) {
      n0.fromBufferAttribute(nrm, i);
      n1.fromBufferAttribute(nrm, i + 1);
      n2.fromBufferAttribute(nrm, i + 2);
      n.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
    }
  }
  return {
    bowGeom: bowP.length ? makeGeomFromPacked(bowP, bowN) : null,
    restGeom: restP.length ? makeGeomFromPacked(restP, restN) : null,
  };
}

function assignBowFiberglassToTube(model, mapped, boat) {
  if (!boat.bowAsTube) return;
  const fiberglass = mapped.fiberglass;
  if (!fiberglass?.meshes?.length) return;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const span = box.max.x - box.min.x;
  const bowStart = box.max.x - span * (boat.bowTubeFraction || 0.14);
  if (!mapped.tube) mapped.tube = { mats: [], meshes: [] };
  const remaining = [];
  fiberglass.meshes.forEach((mesh) => {
    const split = splitMeshByBowX(mesh, bowStart);
    if (!split?.bowGeom) {
      remaining.push(mesh);
      return;
    }
    const bowMesh = new THREE.Mesh();
    bowMesh.geometry = split.bowGeom;
    const sourceMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const bowMat = sourceMat.clone();
    bowMat.name = 'tm_tube_bow';
    finishColorableMaterial(bowMat);
    bowMesh.material = bowMat;
    bowMesh.position.copy(mesh.position);
    bowMesh.quaternion.copy(mesh.quaternion);
    bowMesh.scale.copy(mesh.scale);
    bowMesh.castShadow = mesh.castShadow;
    bowMesh.receiveShadow = mesh.receiveShadow;
    bowMesh.frustumCulled = mesh.frustumCulled;
    mesh.parent.add(bowMesh);
    mapped.tube.mats.push(bowMat);
    mapped.tube.meshes.push(bowMesh);
    if (split.restGeom) {
      mesh.geometry = split.restGeom;
      remaining.push(mesh);
    } else {
      mesh.visible = false;
    }
  });
  fiberglass.meshes = remaining;
}

export default function Customizer3D({ boat = INFINITY_280_3D }) {
  const { models } = useModels();
  const backModel = boat.resolveBackModel?.(models);
  const backTo = backModel ? `/models/${backModel.id}` : '/';
  const hostRef = useRef(null);
  const partsRef = useRef({});
  const tourRef = useRef({ goTo: () => {} });
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Loading 3D boat…');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [compact, setCompact] = useState(false);
  const [selected, setSelected] = useState(boat.parts[0]);
  const [selectedColors, setSelectedColors] = useState(() => ({ ...boat.defaults }));
  const [hint, setHint] = useState(true);
  const [grabbing, setGrabbing] = useState(false);
  const [tuneOpen, setTuneOpen] = useState(false);
  const [look, setLook] = useState(() =>
    typeof window === 'undefined' ? DEFAULT_STUDIO_LOOK : loadStudioLook(boat.lookStorageKey)
  );
  const lookRef = useRef(look);
  const studioRef = useRef(null);

  lookRef.current = look;

  function updateLook(patch) {
    const next = { ...lookRef.current, ...patch };
    lookRef.current = next;
    setLook(next);
    saveStudioLook(next, boat.lookStorageKey);
    applyStudioLook(studioRef.current, next);
  }

  const availableColors = useMemo(() => {
    const next = {};
    boat.parts.forEach((key) => {
      next[key] = boat.colors[key] || [];
    });
    return next;
  }, [boat]);

  const tour = useMemo(
    () => boat.parts.map((key) => ({ key, label: boat.labels[key] || key })),
    [boat]
  );

  useEffect(() => {
    const previous = document.title;
    document.title = boat.draft ? `${boat.title} 3D draft | Tiger Marine` : `${boat.title} | Tiger Marine`;
    return () => {
      document.title = previous;
    };
  }, [boat.draft, boat.title]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1099px)');
    const apply = () => setCompact(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    if (!boat.noindex) return undefined;
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    return () => robots.remove();
  }, [boat.noindex]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let disposed = false;
    let frame;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);

    const perf = boat.performance || {};
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: perf.logDepth !== false,
    });
    applyReferenceRenderer(renderer);
    scene.background = new THREE.Color(STUDIO_BACKGROUND);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enableRotate = true;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.rotateSpeed = 0.68;
    controls.zoomSpeed = 0.85;
    controls.minPolarAngle = 0.32;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.autoRotate = false;

    const lights = addReferenceLights(scene);
    const studio = { renderer, scene, ...lights, floor: null, bands: null };
    studioRef.current = studio;
    applyStudioLook(studio, lookRef.current);

    const rig = new THREE.Group();
    scene.add(rig);

    const fit = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      const maxRatio = perf.maxPixelRatio || (w < 1100 ? 1.25 : 1.6);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const side = w >= 1100 ? Math.round(w * 0.24) : 0;
      if (side) camera.setViewOffset(w + side * 2, h, side, 0, w, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);

    const stations = tour.map((step, index) => ({
      ...step,
      yaw: (index / tour.length) * Math.PI * 2,
      object: null,
    }));
    let stationIndex = 0;
    let anim = null;
    const camOffset = new THREE.Vector3();
    const camSpherical = new THREE.Spherical();

    const cameraTheta = () => {
      camOffset.copy(camera.position).sub(controls.target);
      camSpherical.setFromVector3(camOffset);
      return wrapAngle(camSpherical.theta);
    };

    const applyCameraTheta = (theta) => {
      camOffset.copy(camera.position).sub(controls.target);
      camSpherical.setFromVector3(camOffset);
      camSpherical.theta = theta;
      camSpherical.makeSafe();
      camOffset.setFromSpherical(camSpherical);
      camera.position.copy(controls.target).add(camOffset);
      camera.lookAt(controls.target);
    };

    const highlightPart = (key) => {
      Object.entries(partsRef.current).forEach(([partKey, mats]) => {
        mats.forEach((mat) => {
          if (!mat?.emissive) return;
          if (partKey === key) {
            mat.emissive.setHex(0x2a2314);
            mat.emissiveIntensity = 0.2;
          } else {
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }
        });
      });
    };

    const applyStationState = (index) => {
      if (index === stationIndex) return;
      stationIndex = index;
      const key = stations[index].key;
      highlightPart(key);
      setSelected(key);
    };

    const nearestIndex = (yaw) => {
      let best = 0;
      let bestAbs = Infinity;
      stations.forEach((step, index) => {
        const d = Math.abs(shortestDelta(yaw, step.yaw));
        if (d < bestAbs) {
          bestAbs = d;
          best = index;
        }
      });
      return best;
    };

    const animateTo = (index, direction = 'forward') => {
      const to = stations[index].yaw;
      const from = cameraTheta();
      const delta = direction === 'forward' ? forwardDelta(from, to) : shortestDelta(from, to);
      camOffset.copy(camera.position).sub(controls.target);
      camSpherical.setFromVector3(camOffset);
      anim = {
        fromTheta: from,
        delta,
        phi: camSpherical.phi,
        radius: camSpherical.radius,
        toIndex: index,
        start: performance.now(),
        duration: 920,
      };
      controls.enabled = false;
    };

    tourRef.current = {
      goTo: (key) => {
        if (!stations.length) return;
        const index = stations.findIndex((step) => step.key === key);
        if (index < 0) return;
        setHint(false);
        animateTo(index, 'shortest');
      },
    };

    const onControlStart = () => {
      anim = null;
      controls.enabled = true;
      setHint(false);
      setGrabbing(true);
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onControlEnd = () => {
      setGrabbing(false);
      renderer.domElement.style.cursor = 'grab';
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);

    const tick = () => {
      if (disposed) return;
      if (anim) {
        const t = Math.min(1, (performance.now() - anim.start) / anim.duration);
        const eased = easeInOut(t);
        camSpherical.theta = anim.fromTheta + anim.delta * eased;
        camSpherical.phi = anim.phi;
        camSpherical.radius = anim.radius;
        camSpherical.makeSafe();
        camOffset.setFromSpherical(camSpherical);
        camera.position.copy(controls.target).add(camOffset);
        camera.lookAt(controls.target);
        if (t >= 1) {
          applyStationState(anim.toIndex);
          anim = null;
          controls.enabled = true;
          controls.update();
        } else {
          applyStationState(nearestIndex(wrapAngle(camSpherical.theta)));
        }
      } else {
        controls.update();
        applyStationState(nearestIndex(cameraTheta()));
      }
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    tick();

    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    draco.preload();
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    setStatus('Loading 3D boat…');
    loader.load(
      boat.modelUrl,
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        const rot = boat.modelRotation;
        if (Array.isArray(rot) && rot.length) {
          model.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
          model.updateMatrixWorld(true);
        }
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        model.position.sub(center);
        model.scale.setScalar(6 / Math.max(size.x, size.y, size.z, 0.001));

        const clones = new Map();
        const clonedFor = (mat, part) => {
          const key = `${mat.uuid}:${part}`;
          if (!clones.has(key)) {
            const copy = mat.clone();
            copy.name = `${part}:${mat.name || 'mat'}`;
            clones.set(key, copy);
          }
          return clones.get(key);
        };

        const mapped = {};
        model.traverse((obj) => {
          if (!obj.isMesh && !obj.isLine) return;
          if (obj.isLine) {
            obj.visible = false;
            return;
          }
          obj.frustumCulled = Boolean(perf.frustumCulled);
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          let colorable = false;
          const nextList = list.map((mat) => {
            if (!mat) return mat;
            prepareMaterial(mat, boat);
            const part = partForMesh(obj, mat, boat);
            if (!part) return mat;
            colorable = true;
            const used = boat.cloneMaterials ? clonedFor(mat, part) : mat;
            if (used !== mat) prepareMaterial(used, boat);
            if (!mapped[part]) mapped[part] = { mats: [], meshes: [] };
            if (!mapped[part].mats.includes(used)) mapped[part].mats.push(used);
            mapped[part].meshes.push(obj);
            return used;
          });
          obj.castShadow = perf.shadows === 'parts' ? colorable : perf.shadows !== false;
          obj.receiveShadow = perf.shadows !== false;
          obj.material = Array.isArray(obj.material) ? nextList : nextList[0];
        });

        assignBowFiberglassToTube(model, mapped, boat);

        Object.entries(boat.defaults).forEach(([key, name]) => {
          const hex = getStudioColorHex(name);
          (mapped[key]?.mats || []).forEach((mat) => {
            if (!mat?.color) return;
            mat.color.set(hex);
            if (boat.parts.includes(key)) finishColorableMaterial(mat);
            mat.needsUpdate = true;
          });
        });
        partsRef.current = Object.fromEntries(
          Object.entries(mapped).map(([key, value]) => [key, value.mats])
        );

        model.updateMatrixWorld(true);
        const hullBox = new THREE.Box3().setFromObject(model);
        model.position.y -= hullBox.min.y;
        model.position.y += 0.48;
        model.updateMatrixWorld(true);
        const ground = addReferenceGround(scene, 0);
        if (studioRef.current) {
          studioRef.current.floor = ground.floor;
          studioRef.current.bands = ground.studioShadows;
          applyStudioLook(studioRef.current, lookRef.current);
        }
        if (perf.shadows !== 'parts' && perf.shadows !== false) markShadowReady(model);
        rig.add(model);

        stations.forEach((step) => {
          let local = attachOnHull(step.key, hullBox);
          if (mapped[step.key]?.meshes?.length) {
            const partBox = new THREE.Box3();
            mapped[step.key].meshes.forEach((mesh) => partBox.expandByObject(mesh));
            if (!partBox.isEmpty()) local.lerp(partBox.getCenter(new THREE.Vector3()), 0.35);
          }
          const marker = new THREE.Object3D();
          marker.position.copy(local);
          model.add(marker);
          step.object = marker;
          step.yaw = wrapAngle(Math.atan2(local.x, local.z));
        });

        stations.sort((a, b) => a.yaw - b.yaw);
        fit();
        frameCamera(camera, controls, rig);
        stationIndex = -1;
        applyCameraTheta(stations[0].yaw);
        applyStationState(0);
        setReady(true);
        setStatus('');
        loadStudioHdri(renderer, scene, {
          onLoad: (env) => {
            if (disposed) {
              env.dispose();
              scene.environment = null;
              return;
            }
            applyStudioLook(studioRef.current, lookRef.current);
          },
        });
      },
      (event) => {
        if (!event.total) return;
        setProgress(Math.round((event.loaded / event.total) * 100));
      },
      (err) => {
        if (disposed) return;
        const missing = String(err?.message || err).includes('404') || err?.status === 404;
        setError(
          missing
            ? boat.missingMessage
            : `Could not load the 3D model. ${err?.message || err}`
        );
        setStatus('');
      }
    );

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      tourRef.current = { goTo: () => {} };
      studioRef.current = null;
      controls.dispose();
      draco.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    };
  }, [boat, tour]);

  const handleColorChange = (partKey, name) => {
    const hex = getStudioColorHex(name);
    (partsRef.current[partKey] || []).forEach((mat) => {
      if (!mat?.color) return;
      mat.color.set(hex);
      if (boat.parts.includes(partKey)) finishColorableMaterial(mat);
      mat.needsUpdate = true;
    });
    setSelectedColors((prev) => ({ ...prev, [partKey]: name }));
    setSelected(partKey);
  };

  return (
    <div className={`${compact ? 'min-h-[100dvh] overflow-x-hidden overflow-y-auto' : 'h-[100dvh] overflow-hidden'} pt-20 bg-[#ECEDEF] text-midnight-slate`}>
      <header className={`${compact ? 'relative z-50' : 'absolute top-20 left-0 right-0 z-50 pointer-events-none'} px-5 h-[3.4rem] flex items-center justify-between`}>
        <div className="min-w-0 pointer-events-auto">
          <h1 className={`${compact ? 'text-base tracking-[0.14em]' : 'text-[1.2rem] tracking-[0.22em]'} font-medium uppercase truncate`} style={{ color: GOLD }}>
            {boat.title}
          </h1>
          <p className={`mt-0.5 uppercase text-[#071333]/38 ${compact ? 'text-[9px] tracking-[0.16em]' : 'text-[10px] tracking-[0.28em]'}`}>
            {boat.subtitle}
          </p>
        </div>
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            className="text-xs text-[#85898f] hover:text-smoked-saffron"
            onClick={() => setTuneOpen((open) => !open)}
          >
            {tuneOpen ? 'Hide tuner' : 'Tune look'}
          </button>
          <Link to={backTo} className="text-xs text-[#85898f] hover:text-smoked-saffron">
            Back
          </Link>
        </div>
      </header>

      <div className={compact ? 'w-full' : 'h-[calc(100dvh-5rem)]'}>
        <div className={`relative ${compact ? 'h-[52dvh] min-h-[280px]' : 'h-full'}`} style={{ background: STUDIO_BACKGROUND }}>
          <div
            ref={hostRef}
            className="absolute inset-0 z-10"
            style={{ cursor: grabbing ? 'grabbing' : 'grab' }}
          />
          {ready && tuneOpen && !compact && (
            <StudioLookPanel
              look={look}
              onChange={updateLook}
              onReset={() => updateLook({ ...DEFAULT_STUDIO_LOOK })}
              onClose={() => setTuneOpen(false)}
            />
          )}
          {ready && !compact && (
            <Customizer3DHud
              partKey={selected}
              selectedColors={selectedColors}
              availableColors={availableColors}
              onColorChange={handleColorChange}
              onGoTo={(key) => tourRef.current.goTo(key)}
              hint={hint}
              callouts={boat.callouts}
              labels={boat.labels}
            />
          )}
          {!ready && (
            <div className="absolute inset-0 z-30 grid place-items-center pointer-events-none">
              <div className="rounded-2xl bg-white/80 px-6 py-5 text-center shadow-sm max-w-md">
                <p className="text-sm text-[#071333]">{status || 'Preparing…'}</p>
                {progress > 0 && (
                  <p className="mt-2 text-[11px] uppercase tracking-[0.16em] text-black/40">{progress}%</p>
                )}
                {error && <p className="mt-3 text-sm text-[#8B0000]">{error}</p>}
              </div>
            </div>
          )}
        </div>
        {ready && tuneOpen && compact && (
          <StudioLookPanel
            look={look}
            compact
            onChange={updateLook}
            onReset={() => updateLook({ ...DEFAULT_STUDIO_LOOK })}
            onClose={() => setTuneOpen(false)}
          />
        )}
        {ready && compact && (
          <Customizer3DHud
            partKey={selected}
            selectedColors={selectedColors}
            availableColors={availableColors}
            onColorChange={handleColorChange}
            onGoTo={(key) => tourRef.current.goTo(key)}
            hint={hint}
            stacked
            callouts={boat.callouts}
            labels={boat.labels}
          />
        )}
      </div>
    </div>
  );
}
