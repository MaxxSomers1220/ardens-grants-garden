import * as THREE from "./vendor/three-0.180.0/three.module.min.js";

// Local comparison only. A regular page load uses the untouched scene.
const presets = {
  A: { sky: 0xfff6ea, ground: 0x83ad98, sun: 0xffe3ae, power: 2.1, lift: 1.55,
    rim: 0xfff3d1, fog: 0xb5dede, reach: .44, air: '#79bad8', glow: '#ffefc6' },
  B: { sky: 0xb5f6f7, ground: 0x4c738e, sun: 0xffdeac, power: 2.6, lift: .94,
    rim: 0x82fff0, fog: 0x369499, reach: .65, air: '#014854', glow: '#ffdfa2' },
  C: { sky: 0xfbd1bf, ground: 0x745a85, sun: 0xffad62, power: 3.2, lift: .52,
    rim: 0xffc982, fog: 0xf2b590, reach: 1.12, air: '#794d76', glow: '#ffcf88' },
};
const key = new URLSearchParams(location.search).get('lighting');
export const preview = ['Original', ...Object.keys(presets)].includes(key);
export const edge = { value: new THREE.Vector3() };
let mode;
if (preview) {
  const select = document.createElement('select');
  select.id = 'lightTest';
  select.setAttribute('aria-label', 'Preview lighting');
  ['Original', 'A · Morning Garden', 'B · Enchanted Botanical World', 'C · Cinematic Golden Hour']
    .forEach(label => select.add(new Option(label, label.split(' ')[0])));
  select.style.cssText = 'pointer-events:auto;margin:auto;background:#f7f1e3;color:#2e3a45;padding:9px;border-radius:12px;font:bold 14px system-ui';
  document.querySelector('.garden-header').append(select);
  select.value = key;
  select.onchange = () => {
    mode = select.value;
    window.dispatchEvent(new Event('garden-lighting'));
  };
  select.onchange();
}

// Two feathered footprints in a single batch. Project the sun onto each
// tangent plane in world space so shadows turn correctly on the spinning globe.
function footprints(layout, globe) {
  const geometry = new THREE.PlaneGeometry(2, 2, globe ? 1 : 4, globe ? 1 : 2);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { sunlight: { value: new THREE.Vector3() }, reach: { value: 0 } },
    vertexShader: `
      uniform vec3 sunlight;
      uniform float reach;
      varying vec2 disc;
      varying float density;
      void main(){
        vec3 base = (modelMatrix * instanceMatrix[3]).xyz;
        vec3 n = mat3(modelMatrix) * instanceMatrix[0].xyz;
        vec3 dims = instanceMatrix[1].xyz;
        float incidence = dot(n, sunlight);
        vec3 axis = normalize(incidence*n - sunlight + vec3(.0001));
        float shadowLength = dims.z * reach * dims.y * smoothstep(-.15,.35,incidence);
        vec3 offset = axis * (position.x * dims.x + shadowLength * (.48 + .58*position.x))
                    + cross(n,axis) * position.y * dims.x * .8;
        vec3 point = base + offset + n * (.009 - dot(offset,offset)*instanceMatrix[2].x);
        gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
        disc = position.xy;
        density = mix(.71,.38*smoothstep(-.15,.35,incidence),dims.z);
      }`,
    fragmentShader: `
      varying vec2 disc;
      varying float density;
      void main(){
        float fade = max(0.,1.-dot(disc,disc));
        gl_FragColor = vec4(.045,.065,.14,density*fade*fade);
      }`
  });
  const mesh = new THREE.InstancedMesh(geometry, material, layout.picks.length * 2);
  mesh.frustumCulled = false;
  layout.picks.forEach(({position, width, height}, i) => {
    const normal = globe ? position.clone() : layout.globeCenter ?
      position.clone().sub(layout.globeCenter) : new THREE.Vector3(0,1,0);
    const curve = !globe && layout.globeCenter ? .5 / normal.length() : 0;
    normal.normalize();
    for (const cast of [0,1]) {
      const radius = Math.max(globe ? .045 : .13, width * (cast ? .56 : .48));
      mesh.setMatrixAt(2*i+cast, new THREE.Matrix4().makeBasis(normal,
        new THREE.Vector3(radius,height,cast),new THREE.Vector3(curve,0,0)).setPosition(position));
    }
  });
  layout.plotGroup.add(mesh);
  return mesh;
}

export function comparison({scene, canvas, ambient, sun, fill, rim, globe = false}) {
  const lights = [ambient,sun,fill,rim];
  const originals = lights.map(light => light.clone());
  const mist = new THREE.Fog();
  function copyLight(to, from) {
    to.color.copy(from.color);
    to.groundColor?.copy(from.groundColor);
    to.position.copy(from.position);
    to.intensity = from.intensity;
  }
  const surface = canvas.closest(globe ? '.garden-scene' : '.garden-bed-stage');
  let previous;
  return (layout, camera, research, seconds, render) => {
    const p = presets[mode];

    if (previous !== mode || (p && !surface.style.backgroundImage)) {
      previous = mode;
      surface.style.backgroundImage = p ? `radial-gradient(ellipse at 27% 20%, ${p.glow}88, transparent 34%),
        linear-gradient(${p.air}ec, ${p.air}ab 46%, ${p.glow}69 68%, transparent),
        url("./assets/${globe ?  (innerWidth < innerHeight * .8 ? 'arden-sky-portrait' : 'arden-sky') : 'arden-twilight'}.webp")` : '';
    }
    if (layout.shadows) layout.shadows.visible = !p;
    if (layout.lightShadows) layout.lightShadows.visible = !!p;
    if (!p) return render();
    const oldFog = scene.fog;
    lights.forEach((light,i) => copyLight(originals[i], light));
    const drift = .035 * Math.sin(seconds * .24);
    ambient.color.set(p.sky);
    ambient.groundColor.set(p.ground);
    ambient.intensity = mode === 'A' ? 1.68 : 1.24;
    sun.position.set(-1 + drift,p.lift,.54).normalize();
    if (research) sun.color.set(p.sun);
    sun.intensity = research ? p.power + drift : 1.08;
    fill.intensity = .41;
    rim.position.set(-.6,.72,-1);
    rim.color.set(p.rim);
    rim.intensity = research ? 1.42 : .65;
    edge.value.set(rim.color.r, rim.color.g, rim.color.b).multiplyScalar(mode === 'B' ? .53 : .24);
    edge.value.x += drift;
    const walk = camera.isPerspectiveCamera;
    mist.color.set(p.fog);
    mist.near = walk ? 2 : globe ? 30 : 35;
    mist.far = mist.near + (walk ? 20 : mode === 'A' ? 20 : 16);
    scene.fog = mist;
    const mesh = layout.lightShadows ??= footprints(layout,globe);
    mesh.material.uniforms.sunlight.value.copy(sun.position);
    mesh.material.uniforms.reach.value = p.reach;
    try { render(); }
    finally {
      scene.fog = oldFog;
      edge.value.setScalar(0);
      lights.forEach((light,i) => copyLight(light, originals[i]));
    }
  };
}
