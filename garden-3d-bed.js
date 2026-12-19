import * as THREE from "./vendor/three-0.180.0/three.module.min.js";
import { createBedSway } from "./garden-bed-sway.js";
import { createDeadlineTerrace } from "./garden-3d-deadline-terrace.js";
import { frameGardenTerrace } from "./garden-terrace-camera.js";

const up = new THREE.Vector3(0, 1, 0);
const defaultPose = { yaw: .26, pitch: .66, zoom: 1 };
const overviewTilt = [.23, 1.40];
const terraceTurnDuration = 580;
const terracePitch = .74;
const shadowOpacity = .62 / .80;
const { clamp, lerp } = THREE.MathUtils;
const gestureThreshold = 6;
const walkZoomLevels = [.65, .8, 1, 1.22, 1.45];
const defaultWalkZoom = 2;
const walkZoomDuration = 250;

function loop(width, depth, roundness, elevation, waviness, phase) {
  return Array.from({ length: 64 }, (_, index) => {
    const angle = 2 * Math.PI * index / 64;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const ripple = waviness * (.65 * Math.sin(3 * angle + phase) + .35 * Math.cos(7 * angle - phase));
    const x = Math.sign(cosine) * (width / 2 + ripple) * Math.abs(cosine) ** roundness
      + waviness * .32 * Math.sin(angle + phase);
    const z = Math.sign(sine) * (depth / 2 + ripple) * Math.abs(sine) ** roundness
      + waviness * .26 * Math.cos(2 * angle - phase);
    return new THREE.Vector3(x, elevation(x, z), z);
  });
}

function createSurface(coverRings = [.19, .38, .56, .74, .89]) {
  const vertices = [];
  const colors = [];
  function triangle(a, b, c, color) {
    for (const point of [a, b, c]) {
      const tint = typeof color === "function" ? color(point) : color;
      vertices.push(point.x, point.y, point.z);
      colors.push(tint.r, tint.g, tint.b);
    }
  }
  function quad(a, b, c, d, color) {
    triangle(a, b, c, color);
    triangle(a, c, d, color);
  }
  function band(inner, outer, tint) {
    for (let index = 0; index < inner.length; index++) {
      const next = (index + 1) % inner.length;
      quad(inner[index], inner[next], outer[next], outer[index], tint(index));
    }
  }
  function wall(lower, upper, tint) {
    for (let index = 0; index < lower.length; index++) {
      const next = (index + 1) % lower.length;
      quad(lower[index], upper[index], upper[next], lower[next], tint(index));
    }
  }
  function cover(edge, elevation, tint, [originX, originZ] = [0, 0]) {
    const center = new THREE.Vector3(originX, elevation(originX, originZ), originZ);
    const rings = coverRings.map(fraction => edge.map(point => {
      const x = originX + (point.x - originX) * fraction;
      const z = originZ + (point.z - originZ) * fraction;
      return new THREE.Vector3(x, elevation(x, z), z);
    }));
    rings.push(edge);
    for (let index = 0; index < edge.length; index++) {
      const next = (index + 1) % edge.length;
      triangle(center, rings[0][next], rings[0][index], tint);
    }
    for (let index = 1; index < rings.length; index++) {
      band(rings[index - 1], rings[index], () => tint);
    }
  }
  function ribbon(start, end, steps, point, width, tint) {
    let left = point(start, -width(start));
    let right = point(start, width(start));
    for (let index = 1; index <= steps; index++) {
      const at = lerp(start, end, index / steps);
      const nextLeft = point(at, -width(at));
      const nextRight = point(at, width(at));
      quad(left, nextLeft, nextRight, right, tint(index));
      left = nextLeft;
      right = nextRight;
    }
  }
  function mesh() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  }
  return { triangle, band, wall, cover, ribbon, mesh };
}

function addTrail(surface, coordinates, elevation, color, edge, size = 1) {
  const route = new THREE.CatmullRomCurve3(
    coordinates.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "chordal");
  function point(t, offset, lift) {
    const position = route.getPoint(t);
    const direction = route.getTangent(t);
    position.x += direction.z * offset;
    position.z -= direction.x * offset;
    position.y = elevation(position.x, position.z) + lift;
    return position;
  }
  const halfWidth = t => size * (.078 + .155 * Math.sin(Math.PI * t) ** .64 + .016 * Math.sin(t * 16));
  surface.ribbon(0, 1, 44, (t, width) => point(t, width, .027), halfWidth, () => edge);
  surface.ribbon(.014, .986, 43, (t, width) => point(t, width, .032),
    t => halfWidth(t) * .77, index => color.clone().multiplyScalar(.98 + .029 * Math.cos(index * 1.9)));
}

function groundShadow(edge, tint) {
  const level = Math.min(...edge.map(point => point.y)) - .013;
  const rings = [[.54, .19], [.83, .15], [1.02, .083], [1.19, 0]];
  const positions = [.21, level, .04];
  const colors = [tint.r, tint.g, tint.b, .20];
  const indices = [];
  for (const [ring, [extent, opacity]] of rings.entries()) {
    for (const [index, point] of edge.entries()) {
      positions.push(point.x * extent + .21, level, point.z * extent + .04);
      colors.push(tint.r, tint.g, tint.b, opacity);
      const current = 1 + ring * edge.length + index;
      const next = 1 + ring * edge.length + (index + 1) % edge.length;
      if (ring === 0) indices.push(0, next, current);
      else indices.push(current - edge.length, next - edge.length, next, current - edge.length, next, current);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
}

function finishBed(bed, plotGroup, { crop, cropGroup, groundMesh, fit, wet, shadowColor, markers,
  walkStops, walkTrail, bodyMesh, globeCenter, normalAtWorld, terraceAnchors }) {
  const { picks } = crop;
  const pickMeshes = cropGroup.children;
  const sway = createBedSway(THREE, picks, pickMeshes, bed.slots);
  const shadowDisc = new THREE.CircleGeometry(1, 14);
  const shadowColors = new Float32Array(shadowDisc.attributes.position.count * 4).fill(1);
  for (let index = 3; index < shadowColors.length; index += 4) shadowColors[index] = index === 3 ? .80 : 0;
  shadowDisc.setAttribute("color", new THREE.BufferAttribute(shadowColors, 4));
  const shadows = new THREE.InstancedMesh(shadowDisc,
    new THREE.MeshBasicMaterial({ color: shadowColor, vertexColors: true, transparent: true,
      opacity: shadowOpacity, depthWrite: false }), picks.length);
  const position = new THREE.Vector3();
  const size = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 0, 1);
  const surfaceNormal = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  picks.forEach((pick, index) => {
    const extent = Math.min(.74, .15 + pick.width * .44);
    if (normalAtWorld) normalAtWorld(pick.position, surfaceNormal);
    else surfaceNormal.copy(up);
    position.copy(pick.position).addScaledVector(surfaceNormal, .006);
    rotation.setFromUnitVectors(normal, surfaceNormal);
    size.set(extent, extent * .64, 1);
    shadows.setMatrixAt(index, matrix.compose(position, rotation, size));
  });
  shadows.instanceMatrix.needsUpdate = true;
  shadows.computeBoundingSphere();
  plotGroup.add(shadows);

  const byId = new Map(picks.map(pick => [pick.id, pick]));
  let framing;
  if (globeCenter) {
    framing = [...fit];
    for (const pick of picks) {
      const top = pick.position.clone().addScaledVector(pick.axis || up, pick.height);
      const extent = pick.width / 2 + sway.reach(pick);
      for (const side of [-1, 1]) {
        framing.push(top.clone().add(new THREE.Vector3(side * extent, 0, side * extent)));
        framing.push(top.clone().add(new THREE.Vector3(side * extent, 0, -side * extent)));
      }
    }
  }
  const groundMeshes = bodyMesh ? [groundMesh, bodyMesh] : [groundMesh];
  return { plotGroup, crop, picks, byId, pickMeshes, groundMeshes, bodyMesh, fit: framing, globeCenter,
    wet, markers, terraceAnchors, sway, shadows, walkStops, walkTrail };
}

function disposeGroup(group) {
  const materials = new Set();
  group.traverse(node => {
    if (node.isInstancedMesh) node.dispose();
    node.geometry?.dispose();
    if (node.material) materials.add(node.material);
  });
  for (const material of materials) material.dispose();
}

export function createGardenBed3D({
  canvas,
  paint = {},
  onAnchor = () => {},
  onVisitors = () => {},
  onTerraces = () => {},
  onHover = () => {},
  onSelect = () => {},
  onWalk = () => {},
  onOverviewTerrace = () => {},
  onUnavailable = () => {},
}) {
  const touch = matchMedia("(pointer: coarse)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) throw new Error("WebGL 2 is unavailable for the garden bed.");
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const overviewCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 95);
  const walkCamera = new THREE.PerspectiveCamera(58, 1, .06, 65);
  const haze = new THREE.Fog(paint.cream || "#F7F1E3", 4.5, 18);
  let camera = overviewCamera;
  const ambient = new THREE.HemisphereLight(0xfff1e1, 0xc4aaa0, 1.60);
  const sun = new THREE.DirectionalLight(paint.light || "#F2C14E", 1.58);
  const fill = new THREE.DirectionalLight(0xe5eff1, .39);
  const rim = new THREE.DirectionalLight(paint.crayonPink || "#D7B1BA", .52);
  sun.position.set(-9, 11, 7);
  fill.position.set(8, 6, 8);
  rim.position.set(4, 7, -10);
  scene.add(ambient, sun, fill, rim);
  const warm = new THREE.Color(paint.light || "#F2C14E").lerp(new THREE.Color("#FFF0D8"), .75);
  const cool = new THREE.Color(paint.crayonBlue || "#8BB4CF").lerp(new THREE.Color("#F2F4F2"), .75);
  const rimTint = rim.color.clone();
  const ring = new THREE.Mesh(new THREE.RingGeometry(.83, 1, 32),
    new THREE.MeshBasicMaterial({ color: paint.cream || "#F7F1E3", depthWrite: false }));
  ring.visible = false;
  scene.add(ring);

  const lifecycle = new AbortController();
  const listen = (target, type, callback, options = {}) =>
    target.addEventListener(type, callback, { ...options, signal: lifecycle.signal });
  const pose = { ...defaultPose };
  const view = new THREE.Vector3();
  const screen = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const ringNormal = new THREE.Vector3(0, 0, 1);
  const crownPoint = new THREE.Vector3();
  const walkAim = new THREE.Vector3();
  const walkLook = new THREE.Spherical();
  const turnMatrix = new THREE.Matrix4();
  let bed;
  let group;
  let overview;
  let walk;
  let layout;
  let selectedPlant = null;
  let weather = { funding: true, research: true };
  let minimum = 0;
  let highlightedIds;
  let visitorIds;
  let width = 0;
  let height = 0;
  let pixelRatio = 0;
  let unitsPerPixel = 0;
  let frame = 0;
  let visible = false;
  let disposed = false;
  let unavailable = false;
  let dirty = false;
  let swayElapsed = 0;
  let lastSwayAt = null;
  let gesture;
  let hovered = null;
  let pendingHover;
  let pendingPick;
  let walkStop = -1;
  let framedWalkStop = null;
  let walkYaw = 0;
  let walkPitch = 0;
  let walkTravel = null;
  let walkZoom = defaultWalkZoom;
  let walkLens = null;
  let orbitTurn = null;
  let activeTerrace = null;
  let overviewReturnPose = null;
  let terraceSubjects = new Map();
  let terraceBlend = new Map();
  let lastWalkAt = null;

  function reportUnavailable(error) {
    if (disposed || unavailable) return;
    unavailable = true;
    onUnavailable(error);
  }

  function hover(id) {
    if (hovered === id) return;
    hovered = id;
    onHover(id);
  }

  function frameCamera() {
    framedWalkStop = walkStop;
    camera = walkStop < 0 ? overviewCamera : walkCamera;
    scene.fog = walkStop < 0 ? null : haze;
    if (walkStop >= 0) {
      const stop = layout.walkStops[walkStop];
      camera.aspect = width / height;
      if (walkTravel) {
        const t = walkTravel.elapsed / walkTravel.duration;
        const ease = t * t * (3 - 2 * t);
        layout.walkTrail(lerp(walkTravel.start, stop.progress, ease), camera.position);
        camera.quaternion.slerpQuaternions(walkTravel.from, walkTravel.to, ease);
      } else {
        camera.position.copy(stop.position);
        walkLook.setFromVector3(walkAim.subVectors(stop.target, stop.position));
        walkLook.theta += walkYaw;
        walkLook.phi = clamp(walkLook.phi + walkPitch, .15, Math.PI - .15);
        camera.lookAt(walkAim.setFromSpherical(walkLook).add(camera.position));
      }
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      unitsPerPixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (height * camera.zoom);
      return;
    }
    const center = layout.globeCenter;
    const distance = 38;
    const horizontal = distance * Math.cos(pose.pitch);
    camera.position.set(horizontal * Math.sin(pose.yaw), distance * Math.sin(pose.pitch), horizontal * Math.cos(pose.yaw)).add(center);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of layout.fit) {
      view.copy(point).applyMatrix4(camera.matrixWorldInverse);
      minX = Math.min(minX, view.x);
      maxX = Math.max(maxX, view.x);
      minY = Math.min(minY, view.y);
      maxY = Math.max(maxY, view.y);
    }
    const aspect = width / height;
    const overviewHalfHeight = Math.max((maxY - minY) / 2, (maxX - minX) / (2 * aspect)) * 1.065;
    const overviewX = (minX + maxX) / 2;
    const overviewY = (minY + maxY) / 2;
    let halfHeight = overviewHalfHeight;
    let middleX = overviewX;
    let middleY = overviewY;
    // Blend projection bounds as well as the turn, so the view moves into the chosen crops.
    for (const [id, weight] of terraceBlend) {
      const { picks, anchor } = terraceSubjects.get(id);
      const framing = frameGardenTerrace({ bedId: bed.id, picks, anchor, contextPicks: layout.picks, viewMatrix: camera.matrixWorldInverse,
        aspect, overviewHalfHeight });
      if (!framing) continue;
      halfHeight += weight * (framing.halfHeight - overviewHalfHeight);
      middleX += weight * (framing.middleX - overviewX);
      middleY += weight * (framing.middleY - overviewY);
    }
    halfHeight /= pose.zoom;
    const halfWidth = halfHeight * aspect;
    camera.left = middleX - halfWidth;
    camera.right = middleX + halfWidth;
    camera.bottom = middleY - halfHeight;
    camera.top = middleY + halfHeight;
    camera.updateProjectionMatrix();
    unitsPerPixel = halfHeight * 2 / height;
  }

  function requestFrame(render = true) {
    dirty ||= render;
    if (!frame && layout && visible && !unavailable && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function project(point) {
    screen.copy(point).project(camera);
    return { x: (1 + screen.x) * width / 2, y: (1 - screen.y) * height / 2,
      inDepth: walkStop < 0 || screen.z >= -1 && screen.z <= 1 };
  }

  function pixelScale(point) {
    if (walkStop < 0) return unitsPerPixel;
    const e = camera.matrixWorldInverse.elements;
    const depth = -(e[2] * point.x + e[6] * point.y + e[10] * point.z + e[14]);
    return Math.max(walkCamera.near, depth) * unitsPerPixel;
  }

  function selectPlant(id) {
    const selected = layout?.byId.get(id) ?? null;
    if (selectedPlant === selected) return false;
    selectedPlant = selected;
    ring.visible = Boolean(selected);
    if (selected) {
      const normal = selected.axis || up;
      ring.position.copy(selected.position).addScaledVector(normal, .047);
      ring.quaternion.setFromUnitVectors(ringNormal, normal);
      ring.scale.setScalar(clamp(selected.width * .56, .19, .74));
    } else onAnchor(null);
    return true;
  }

  function activateLayout(next) {
    const id = selectedPlant?.id;
    if (layout) layout.plotGroup.visible = false;
    layout = next;
    layout.plotGroup.visible = true;
    selectPlant(id);
    layout.crop.setMinimumScore(minimum, highlightedIds);
    layout.wet.visible = Boolean(weather.funding);
  }

  function showWalkState() {
    const count = walk?.walkStops?.length || bed?.deadlinePath.terraces.length || 0;
    onWalk({
      index: walkStop, count, moving: Boolean(walkTravel), label: layout?.walkStops?.[walkStop]?.label || "",
      canZoomOut: walkZoom > 0, canZoomIn: walkZoom < walkZoomLevels.length - 1,
    });
  }

  function markTerrace(id) {
    if (activeTerrace === id) return;
    activeTerrace = id;
    onOverviewTerrace(id);
  }

  function resetWalkLens() {
    walkZoom = defaultWalkZoom;
    walkCamera.zoom = walkZoomLevels[walkZoom];
    walkLens = null;
  }

  function setWalk(enabled) {
    if (!bed?.deadlinePath.terraces.length || enabled === (walkStop >= 0)) return;
    if (enabled && !walk) {
      const plotGroup = new THREE.Group();
      try {
        const terrain = createDeadlineTerrace(bed, plotGroup, paint, { createSurface, loop, addTrail, groundShadow });
        walk = finishBed(bed, plotGroup, terrain);
        group.add(plotGroup);
        scene.updateMatrixWorld(true);
      } catch (error) {
        disposeGroup(plotGroup);
        reportUnavailable(error);
        return;
      }
    }
    const startAt = enabled && overviewReturnPose
      ? walk.walkStops.findIndex(stop => stop.markerId === activeTerrace) : -1;
    settleOverviewReturn();
    orbitTurn = null;
    walkStop = enabled ? Math.max(0, startAt) : -1;
    activateLayout(enabled ? walk : overview);
    walkTravel = null;
    resetWalkLens();
    lastWalkAt = null;
    walkYaw = walkPitch = 0;
    gesture = undefined;
    pendingHover = undefined;
    hover(null);
    showWalkState();
    requestFrame();
  }

  function stepWalk(offset) {
    if (walkStop < 0 || walkTravel) return;
    const next = walkStop + offset;
    const stops = layout.walkStops;
    if (!stops[next]) return;
    if (!reducedMotion.matches && visible) {
      const previous = stops[walkStop];
      const stop = stops[next];
      const from = new THREE.Quaternion();
      if (camera === walkCamera) from.copy(walkCamera.quaternion);
      else from.setFromRotationMatrix(turnMatrix.lookAt(previous.position, previous.target, up));
      walkTravel = { start: previous.progress, from, elapsed: 0,
        to: new THREE.Quaternion().setFromRotationMatrix(turnMatrix.lookAt(stop.position, stop.target, up)),
        duration: clamp(previous.position.distanceTo(stop.position) * 310, 950, 1550) };
      lastWalkAt = null;
    }
    walkStop = next;
    walkYaw = walkPitch = 0;
    gesture = undefined;
    pendingHover = undefined;
    hover(null);
    showWalkState();
    requestFrame();
  }

  function canPick() {
    return visible && !walkTravel && !walkLens && !orbitTurn && framedWalkStop === walkStop;
  }

  function rayPick({ clientX, clientY, pointerType }) {
    if (!layout || !width || !height || !canPick()) return null;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const x = (clientX - bounds.left) / bounds.width;
    const y = (clientY - bounds.top) / bounds.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    pointer.set(2 * x - 1, 1 - 2 * y);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(layout.pickMeshes, false)[0];
    const surface = raycaster.intersectObjects(layout.groundMeshes, false)[0];
    if (hit && (!surface || hit.distance < surface.distance)) return hit.object.userData.recordIds[hit.instanceId];

    // A narrow stem remains tappable without making adjacent bare soil select a grant.
    const taps = pointerType === "touch" ? 5.4 : 2.6;
    let closest = null;
    let distance = Infinity;
    for (const pick of layout.picks) {
      const foot = layout.sway.point(pick, .18, view);
      const head = layout.sway.point(pick, .79, screen);
      const tolerance = taps * pixelScale(head);
      if (walkStop >= 0 && head.clone().sub(camera.position).dot(raycaster.ray.direction) <= 0) continue;
      const separation = raycaster.ray.distanceSqToSegment(foot, head);
      const reach = Math.min(pick.width * .45, pick.height * .34) + tolerance;
      if (separation > reach * reach || separation >= distance) continue;
      if (surface && surface.distance + tolerance < raycaster.ray.origin.distanceTo(head)) continue;
      closest = pick.id;
      distance = separation;
    }
    return closest;
  }

  function crownVisible(point, projection) {
    if (!projection.inDepth || projection.x < 0 || projection.x > width || projection.y < 0 || projection.y > height) return false;
    if (!layout.bodyMesh) return true;
    pointer.set(projection.x / width * 2 - 1, 1 - projection.y / height * 2);
    raycaster.setFromCamera(pointer, camera);
    const surface = raycaster.intersectObjects(layout.groundMeshes, false)[0];
    return !surface || surface.distance >= raycaster.ray.origin.distanceTo(point);
  }

  function draw(now) {
    frame = 0;
    if (!visible || !layout || unavailable || disposed || document.hidden) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, touch.matches ? 1.25 : 1.55);
    if (ratio !== pixelRatio) {
      pixelRatio = ratio;
      renderer.setPixelRatio(ratio);
      dirty = true;
    }
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      dirty = true;
    }
    const sceneChanged = dirty || Boolean(walkTravel || walkLens || orbitTurn);
    dirty = false;
    if (walkTravel || walkLens || orbitTurn) {
      const delta = lastWalkAt === null ? 0 : Math.min(now - lastWalkAt, 100);
      lastWalkAt = now;
      if (walkTravel) {
        walkTravel.elapsed += delta;
        if (reducedMotion.matches || walkTravel.elapsed >= walkTravel.duration) {
          walkTravel = null;
          showWalkState();
        }
      }
      if (walkLens) {
        walkLens.elapsed += delta;
        const t = reducedMotion.matches ? 1 : Math.min(walkLens.elapsed / walkZoomDuration, 1);
        walkCamera.zoom = lerp(walkLens.from, walkZoomLevels[walkZoom], t * t * (3 - 2 * t));
        if (t === 1) walkLens = null;
      }
      if (orbitTurn) {
        orbitTurn.elapsed += delta;
        advanceOrbit(reducedMotion.matches ? 1 : Math.min(orbitTurn.elapsed / orbitTurn.duration, 1));
      }
    }
    if (sceneChanged) {
      frameCamera();
      const depth = walkStop >= 0 ? (overviewReturnPose ? .70 : 0)
        : [...terraceBlend.values()].reduce((total, weight) => total + weight, 0);
      applyDepthLighting(depth);
    }
    const swaying = !reducedMotion.matches;
    if (swaying) {
      if (lastSwayAt !== null) swayElapsed += Math.min(now - lastSwayAt, 100) / 1000;
      lastSwayAt = now;
    }
    if (sceneChanged || swaying) {
      layout.wet.userData.flowTime.value = weather.flow ? (swaying ? swayElapsed : 0) : -1;
      layout.sway.update(swaying ? swayElapsed : 0, selectedPlant?.id);
      try {
        renderer.render(scene, camera);
      } catch (error) {
        reportUnavailable(error);
        return;
      }
    }
    if (sceneChanged) {
      const visitors = [];
      if (visitorIds && !walkTravel && !orbitTurn && !walkLens) {
        for (const id of visitorIds) {
          const pick = layout.byId.get(id);
          if (!pick) continue;
          const tip = layout.sway.point(pick, 1, crownPoint);
          const projection = project(tip);
          if (crownVisible(tip, projection)) visitors.push({ id, ...projection });
        }
      }
      onVisitors(visitors);
      Object.assign(canvas.dataset, {
        renderer: "webgl", bed: bed.id, plantCount: String(layout.picks.length),
        terraceCount: String(bed.deadlinePath.terraces.length),
        yaw: pose.yaw.toFixed(4), pitch: pose.pitch.toFixed(4), zoom: pose.zoom.toFixed(4),
        cameraMode: walkStop < 0 ? "overview" : "walk", walkStop: String(walkStop), walkMoving: String(Boolean(walkTravel)),
        walkZoom: walkCamera.zoom.toFixed(3), walkZooming: String(Boolean(walkLens)),
        orbitTurning: String(Boolean(orbitTurn)),
        terraceFocus: overviewReturnPose ? activeTerrace : "",
        triangles: String(renderer.info.render.triangles), drawCalls: String(renderer.info.render.calls),
      });
      if (walkStop < 0) {
        // Use the margins beside the globe only when there is room for full labels.
        const showBands = width - height >= 260 && !overviewReturnPose && !orbitTurn;
        const signs = showBands ? layout.markers
          .filter(marker => marker.id !== "entrance")
          .map(({ id, point }) => ({ id, ...project(point) })) : [];
        onTerraces(signs);
      } else if (walkTravel || walkLens) onTerraces([]);
      else {
        const marked = layout.markers.filter(marker => marker.id === layout.walkStops[walkStop].markerId);
        const signs = marked.map(({ id, point }) => ({ id, ...project(point) })).filter(point => point.inDepth);
        // Give the date signs room for the whole sway at the plant's own depth.
        const crowns = layout.picks.map(pick => {
          const crown = view.copy(pick.position).addScaledVector(pick.axis || up, pick.height * .93);
          return { ...project(crown), reach: swaying ? layout.sway.reach(pick) / pixelScale(crown) : 0 };
        }).filter(point => point.inDepth);
        onTerraces(signs, crowns);
      }
    }
    if (sceneChanged || swaying && selectedPlant) {
      const tip = !walkTravel && !orbitTurn && selectedPlant && project(layout.sway.point(selectedPlant, 1, crownPoint));
      onAnchor(tip && crownVisible(crownPoint, tip)
        ? { ...tip, id: selectedPlant.id } : null);
    }
    if (pendingHover) {
      const event = pendingHover;
      pendingHover = undefined;
      hover(rayPick(event));
    }
    if (swaying || walkTravel || walkLens || orbitTurn) requestFrame(false);
  }

  function rotate({ yaw = 0, pitch = 0 } = {}) {
    if (walkTravel) return;
    if (walkStop >= 0) {
      walkYaw = clamp(walkYaw - yaw, -.85, .85);
      walkPitch = clamp(walkPitch - pitch, -.32, .32);
    } else {
      if (overviewReturnPose) {
        const centerYaw = terraceYaw(terraceSubjects.get(activeTerrace).anchor);
        pose.yaw = centerYaw + clamp(wrapAngle(pose.yaw + yaw - centerYaw), -.62, .62);
        pose.pitch = clamp(pose.pitch + pitch, .54, 1.32);
        if (orbitTurn) terraceBlend = new Map([[activeTerrace, 1]]);
      } else {
        if (terraceBlend.size) terraceBlend = new Map();
        markTerrace(null);
        pose.yaw = wrapAngle(pose.yaw + yaw);
        pose.pitch = clamp(pose.pitch + pitch, ...overviewTilt);
      }
      orbitTurn = null;
    }
    requestFrame();
  }

  const wrapAngle = radians => Math.atan2(Math.sin(radians), Math.cos(radians));
  const terraceYaw = anchor => Math.atan2(anchor.x - overview.globeCenter.x, anchor.z - overview.globeCenter.z);

  function advanceOrbit(t) {
    const { from, to, fromBlend, id, yawDelta } = orbitTurn;
    if (t === 1) {
      Object.assign(pose, to);
      terraceBlend = id ? new Map([[id, 1]]) : new Map();
      orbitTurn = null;
      return;
    }
    const ease = t * t * (3 - 2 * t);
    pose.yaw = from.yaw + yawDelta * ease;
    pose.pitch = lerp(from.pitch, to.pitch, ease);
    pose.zoom = lerp(from.zoom, to.zoom, ease);
    terraceBlend = new Map([...fromBlend].map(([key, weight]) => [key, weight * (1 - ease)]));
    if (id) terraceBlend.set(id, (terraceBlend.get(id) || 0) + ease);
  }

  function settleOverviewReturn() {
    if (orbitTurn?.id === null) advanceOrbit(1);
  }

  function turnOverview(to, id, duration) {
    orbitTurn = { from: { ...pose }, to, fromBlend: terraceBlend, id,
      yawDelta: wrapAngle(to.yaw - pose.yaw), elapsed: 0, duration };
    lastWalkAt = null;
    if (reducedMotion.matches || !visible || !duration) advanceOrbit(1);
    requestFrame();
  }

  function focusTerrace(id) {
    if (walkStop >= 0) return;
    const subject = terraceSubjects.get(id);
    if (!subject) return;
    const origin = orbitTurn?.id === null ? orbitTurn.to : pose;
    overviewReturnPose ??= { ...origin };
    gesture = undefined;
    pendingHover = undefined;
    hover(null);
    markTerrace(id);
    turnOverview({ yaw: terraceYaw(subject.anchor), pitch: terracePitch, zoom: 1 }, id, terraceTurnDuration);
  }

  function returnToFullBed() {
    const walking = walkStop >= 0;
    if (overviewReturnPose) {
      const previous = overviewReturnPose;
      overviewReturnPose = null;
      markTerrace(null);
      turnOverview(previous, null, walking ? 0 : terraceTurnDuration);
    }
    if (walking) setWalk(false);
  }

  function applyDepthLighting(depth) {
    rim.color.copy(rimTint).lerp(weather.research ? warm : cool, depth * .63);
    rim.intensity = weather.research ? .52 + depth * .33 : .34 + depth * .13;
    layout.shadows.material.opacity = lerp(shadowOpacity, .96, depth);
  }

  function setWeather(next) {
    weather = next;
    if (layout) layout.wet.visible = Boolean(weather.funding);
    sun.color.copy(weather.research ? warm : cool);
    sun.intensity = weather.research ? 1.58 : 1.10;
    requestFrame();
  }

  function setBed(next) {
    if (bed === next) return;
    const nextGroup = new THREE.Group();
    let nextLayout;
    try {
      const terrain = createDeadlineTerrace(next, nextGroup, paint, { createSurface, loop, addTrail, groundShadow, globe: true });
      nextLayout = finishBed(next, nextGroup, terrain);
    } catch (error) {
      disposeGroup(nextGroup);
      throw error;
    }
    if (group) {
      scene.remove(group);
      disposeGroup(group);
    }
    bed = next;
    group = new THREE.Group();
    group.add(nextGroup);
    overview = nextLayout;
    terraceSubjects = new Map(bed.deadlinePath.terraces.map(band => {
      const anchor = overview.terraceAnchors.find(point => point.id === band.id).point;
      const picks = band.slots.map(slot => overview.byId.get(slot.record.opportunity_id));
      return [band.id, { picks, anchor }];
    }));
    walk = null;
    layout = null;
    selectedPlant = null;
    activateLayout(overview);
    scene.add(group);
    scene.updateMatrixWorld(true);
    pendingHover = undefined;
    gesture = undefined;
    swayElapsed = 0;
    lastSwayAt = null;
    walkStop = -1;
    framedWalkStop = null;
    walkTravel = null;
    orbitTurn = null;
    overviewReturnPose = null;
    terraceBlend = new Map();
    resetWalkLens();
    lastWalkAt = null;
    showWalkState();
    markTerrace(null);
    hover(null);
    onAnchor(null);
    onTerraces([]);
    ring.visible = false;
    Object.assign(pose, defaultPose);
    setWeather(weather);
  }

  listen(canvas, "pointerdown", event => {
    if (!visible || walkTravel || walkLens || framedWalkStop !== walkStop || !event.isPrimary || event.button !== 0) return;
    pendingPick = undefined;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  listen(canvas, "pointermove", event => {
    if (!visible) return;
    if (!gesture) {
      if (event.pointerType !== "touch") {
        pendingHover = event;
        requestFrame(false);
      }
      return;
    }
    if (event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    gesture.distance += Math.hypot(dx, dy);
    if (!gesture.moved && gesture.distance > gestureThreshold) {
      gesture.moved = true;
      pendingHover = undefined;
      hover(null);
    }
    if (gesture.moved) rotate({ yaw: -dx * .008, pitch: dy * .007 });
  });
  listen(canvas, "pointerup", event => {
    if (event.pointerId !== gesture?.id) return;
    const wasDrag = gesture.moved;
    gesture = undefined;
    if (!wasDrag && canPick()) pendingPick = { id: rayPick(event), pointerType: event.pointerType };
  });
  listen(canvas, "click", () => {
    const pick = pendingPick;
    pendingPick = undefined;
    // Let the pointer's click finish activating the canvas before opening a focused dialog.
    if (pick && canPick()) onSelect(pick.id, pick.pointerType);
  });
  listen(canvas, "pointerleave", () => {
    pendingHover = undefined;
    hover(null);
  });
  function cancelDrag(event) {
    if (gesture?.id === event.pointerId) gesture = undefined;
  }
  listen(canvas, "pointercancel", cancelDrag);
  listen(canvas, "lostpointercapture", cancelDrag);
  listen(canvas, "webglcontextlost", event => {
    event.preventDefault();
    reportUnavailable(new Error("The garden bed lost its WebGL context."));
  });
  function restoreFrame() {
    lastSwayAt = null;
    lastWalkAt = null;
    requestFrame();
  }
  listen(document, "visibilitychange", restoreFrame);
  listen(reducedMotion, "change", restoreFrame);
  listen(window, "resize", () => requestFrame(), { passive: true });
  listen(touch, "change", () => requestFrame());
  const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => requestFrame()) : null;
  resize?.observe(canvas);

  return {
    setBed,
    setVisible(show) {
      if (visible === show) return;
      visible = show;
      if (visible) requestFrame();
      else {
        settleOverviewReturn();
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        lastSwayAt = null;
        lastWalkAt = null;
        gesture = undefined;
        pendingHover = undefined;
        pendingPick = undefined;
        hover(null);
        onTerraces([]);
      }
    },
    setWeather,
    setMinimumScore(value, highlights, visitors) {
      highlightedIds = highlights;
      visitorIds = visitors;
      minimum = value;
      layout?.crop.setMinimumScore(value, highlights);
      requestFrame();
    },
    setSelection(id) {
      if (selectPlant(id)) requestFrame();
    },
    rotate,
    focusTerrace,
    returnToFullBed,
    setWalk,
    stepWalk,
    zoom(factor) {
      if (!Number.isFinite(factor) || factor <= 0) return;
      if (walkStop >= 0) {
        const next = clamp(walkZoom + Math.sign(factor - 1), 0, walkZoomLevels.length - 1);
        if (next === walkZoom) return;
        if (!walkTravel && !walkLens) lastWalkAt = null;
        walkZoom = next;
        if (reducedMotion.matches || !visible) {
          walkCamera.zoom = walkZoomLevels[walkZoom];
          walkLens = null;
        } else {
          walkLens = { from: walkCamera.zoom, elapsed: 0 };
        }
        gesture = undefined;
        pendingHover = undefined;
        hover(null);
        showWalkState();
      } else {
        const current = orbitTurn?.to ?? pose;
        current.zoom = clamp(current.zoom * factor, .79, overviewReturnPose ? 1.4 : 1.95);
      }
      requestFrame();
    },
    reset() {
      if (walkStop >= 0) {
        walkYaw = walkPitch = 0;
        resetWalkLens();
        showWalkState();
      }
      else if (overviewReturnPose) {
        returnToFullBed();
      } else {
        orbitTurn = null;
        terraceBlend = new Map();
        Object.assign(pose, defaultPose);
        markTerrace(null);
      }
      requestFrame();
    },
    getProjectedPlants() {
      if (!layout || !width || !height) return [];
      return layout.picks.map(pick => {
        const point = layout.sway.point(pick, .64, crownPoint);
        const projection = project(point);
        return { id: pick.id, ...projection, visible: crownVisible(point, projection) };
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      lifecycle.abort();
      resize?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      disposeGroup(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      delete canvas.dataset.renderer;
    },
  };
}
