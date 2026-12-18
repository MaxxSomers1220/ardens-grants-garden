import * as THREE from "./vendor/three-0.180.0/three.module.min.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const turn = Math.PI * 2;
const rimLatitude = .98;

export function createBedGlobe(apron, ledge, { earth, dry, ink, deep }) {
  const firstAngle = Math.atan2(apron[0].z, apron[0].x);
  const angles = apron.map(({ x, z }) => (Math.atan2(z, x) - firstAngle + turn) % turn);
  const area = apron.reduce((sum, edge, index) => {
    const next = apron[(index + 1) % apron.length];
    return sum + edge.x * next.z - edge.z * next.x;
  }, 0) / 2;
  const rimRadius = Math.sqrt(area / Math.PI) * .96;
  const radius = rimRadius / Math.sin(rimLatitude);
  const curvatureCenter = new THREE.Vector3(0, -radius, 0);

  function outlineRadius(x, z, distance) {
    const angle = (Math.atan2(z, x) - firstAngle + turn) % turn;
    let first = 0;
    let last = angles.length;
    while (last - first > 1) {
      const middle = (first + last) >> 1;
      if (angles[middle] > angle) last = middle;
      else first = middle;
    }
    const a = apron[first];
    const b = apron[last % apron.length];
    return distance * (a.x * b.z - a.z * b.x) / (x * (b.z - a.z) - z * (b.x - a.x));
  }

  function normalAt(x, z, target = new THREE.Vector3()) {
    const distance = Math.hypot(x, z);
    // Give every rim direction the same latitude, while keeping each authored feature on its own radial line.
    const angle = distance ? rimLatitude * distance / outlineRadius(x, z, distance) : 0;
    const scale = distance ? Math.sin(angle) / distance : 0;
    return target.set(x * scale, Math.cos(angle), z * scale);
  }
  function point(position, target = new THREE.Vector3()) {
    const { x, y, z } = position;
    return normalAt(x, z, target).multiplyScalar(radius + y).add(curvatureCenter);
  }
  function normalAtWorld(position, target = new THREE.Vector3()) {
    return target.subVectors(position, curvatureCenter).normalize();
  }
  function bend(mesh) {
    const vertices = mesh.geometry.attributes.position;
    const vertex = new THREE.Vector3();
    for (let index = 0; index < vertices.count; index++) {
      vertex.fromBufferAttribute(vertices, index);
      point(vertex, vertex);
      vertices.setXYZ(index, vertex.x, vertex.y, vertex.z);
    }
    vertices.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    return mesh;
  }

  // Use the same float precision as the terrain attribute so the two meshes meet exactly.
  const rim = ledge.map(({ x, y, z }) => point(new THREE.Vector3(Math.fround(x), Math.fround(y), Math.fround(z))));
  const rimBox = new THREE.Box3().setFromPoints(rim);
  const rimCenter = rimBox.getCenter(new THREE.Vector3());
  const equator = rimCenter.y;
  const depth = rimRadius * .92;
  const pole = new THREE.Vector3(rimCenter.x, equator - depth, rimCenter.z);
  const bodyColors = [deep, new THREE.Color("#239e9c"), new THREE.Color("#4b3886"),
    new THREE.Color("#c66aa0"), earth, dry, new THREE.Color("#3c3062"), ink];
  const positions = [];
  const colors = [];
  const triangles = [];
  const fit = apron.map(vertex => point(vertex));
  const rings = 64;
  const segments = rim.length;

  function addVertex(vertex, mix, angle) {
    // Wavy mineral seams taper into a single color at the pole.
    const wave = Math.sin(angle * 4 + mix * 6) + .5 * Math.sin(angle * 7 - mix * 3);
    const strata = clamp(mix + .055 * wave * Math.sin(Math.PI * mix), 0, 1) * (bodyColors.length - 1);
    const band = Math.min(Math.floor(strata), bodyColors.length - 2);
    const color = bodyColors[band].clone().lerp(bodyColors[band + 1], smoothstep(strata - band, .38, .72));
    positions.push(vertex.x, vertex.y, vertex.z);
    colors.push(color.r, color.g, color.b);
  }

  // Join the bent ledge directly to a rounded underside with a single closed pole.
  for (let ring = 0; ring < rings; ring++) {
    const latitude = lerp(rimLatitude, Math.PI, ring / rings);
    const sweep = Math.sin(latitude) / Math.sin(rimLatitude);
    const down = (Math.cos(rimLatitude) - Math.cos(latitude)) / (1 + Math.cos(rimLatitude));
    for (const [index, edge] of rim.entries()) {
      const angle = index / segments * Math.PI * 2;
      const fullness = (sweep > 1 ? lerp(1, sweep, .44) : sweep) * (1 + .036 * down * Math.cos(angle * 3 + .6));
      const vertex = new THREE.Vector3(
        lerp(rimCenter.x, edge.x, fullness),
        lerp(equator, edge.y, (1 - down) ** 1.35) - depth * down,
        lerp(rimCenter.z, edge.z, fullness),
      );
      addVertex(vertex, down, angle);
      fit.push(vertex);
      const at = ring * segments + index;
      const next = ring * segments + (index + 1) % segments;
      if (ring) triangles.push(at, at - segments, next - segments, at, next - segments, next);
      if (ring === rings - 1) triangles.push(rings * segments, at, next);
    }
  }
  addVertex(pole, 1, 0);
  fit.push(pole, point(new THREE.Vector3(0, .15, 0)));

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  bodyMesh.name = "Rounded garden soil";

  return { point, normalAt, normalAtWorld, bend, bodyMesh, fit,
    globeCenter: new THREE.Box3().setFromPoints(fit).getCenter(new THREE.Vector3()) };
}
