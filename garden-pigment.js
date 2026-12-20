import { edge, preview } from "./garden-lighting.js";
// Anchor the wax strokes to the mesh so the grain turns with each globe.
export function addCrayonFinish(mesh) {
  mesh.material.onBeforeCompile = shader => {
    if (preview) shader.uniforms.lightWash = edge;
    shader.vertexShader = "varying vec3 paperPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n paperPoint = position;"
    );
    shader.fragmentShader = (preview ? "uniform vec3 lightWash;\n" : "") + "varying vec3 paperPoint;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
        vec3 p = paperPoint;
        float footprint = length(fwidth(p));
        vec3 tooth = fract(floor(p * 15.0) * vec3(.1031, .1030, .0973));
        tooth += dot(tooth, tooth.yzx + 33.33);
        float grain = fract((tooth.x + tooth.y) * tooth.z);
        // At walking distance, resolve finer flecks within each stroke.
        vec3 fleck = fract(floor(p * 130.0) * vec3(.1031, .1030, .0973));
        fleck += dot(fleck, fleck.yzx + 33.33);
        float fine = fract((fleck.x + fleck.y) * fleck.z);
        grain = mix(fine, grain, smoothstep(.016, .055, footprint));
        float curve = p.y + .32*p.x + .19*p.z + .31*sin(p.x + .7*p.z);
        float stroke = sin(23.0*curve + 1.8*sin(4.0*p.z) + grain);
        float fade = 1.0 - smoothstep(.05, .21, footprint);
        outgoingLight *= 1.0 + fade * (.38*(grain-.5) + .105*stroke);
        outgoingLight += vec3(.12,.09,.05)*fade*smoothstep(.84,1.,grain);
        float edge = clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
        outgoingLight += vec3(.32,.48,.54)*pow(edge, 3.0) * smoothstep(.01, .045, footprint);
        ${preview ? `
          // Low-frequency shade on the wax surface, including terrace faces.
          float shade = smoothstep(-.75,.65,sin(p.x*.53+p.z*.41+lightWash.r*6.));
          float wall = 1. - abs(dot(normal,normalize(vViewPosition)));
          outgoingLight *= 1. - lightWash.g * (.18*shade + .22*wall);
        ` : ""}
        #include <opaque_fragment>
      `
    );
  };
}
