import * as THREE from "./vendor/three-0.180.0/three.module.min.js";

const { clamp, lerp } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const previewBeds = {
  earth: { trim: .17, minimumZoom: 1.28, maximumZoom: 1.92 },
  rare: { trim: 0, minimumZoom: 1.16, maximumZoom: 1.48 },
};

export function hasTerracePreview(bedId) {
  return Object.hasOwn(previewBeds, bedId);
}

export function frameGardenTerrace({ bedId, picks, contextPicks = [], anchor, viewMatrix, aspect, overviewHalfHeight }) {
  if (!hasTerracePreview(bedId) || !picks.length || !(aspect > 0 && overviewHalfHeight > 0)) return null;
  const settings = previewBeds[bedId];

  const foot = new THREE.Vector3();
  const crown = new THREE.Vector3();
  function boundsFor(pick) {
    foot.copy(pick.position).applyMatrix4(viewMatrix);
    crown.copy(pick.position).addScaledVector(pick.axis || up, pick.height).applyMatrix4(viewMatrix);
    const spread = pick.width * .5;
    return {
      x: (foot.x + crown.x) / 2,
      left: Math.min(foot.x, crown.x) - spread,
      right: Math.max(foot.x, crown.x) + spread,
      bottom: Math.min(foot.y, crown.y) - spread * .20,
      top: Math.max(foot.y, crown.y) + spread * .20,
    };
  }
  const crops = picks.map(boundsFor).sort((a, b) => a.x - b.x);

  // Dense shelves can fill the frame with their middle rows; keep sparse shelves together.
  const trim = Math.floor(crops.length * settings.trim);
  const span = crops.slice(trim, crops.length - trim);
  const left = Math.min(...span.map(crop => crop.left));
  const right = Math.max(...span.map(crop => crop.right));
  const bottom = Math.min(...span.map(crop => crop.bottom));
  const top = Math.max(...span.map(crop => crop.top));
  const middle = (left + right) / 2;
  const anchorX = anchor ? foot.copy(anchor).applyMatrix4(viewMatrix).x : middle;
  const middleX = trim ? lerp(middle, clamp(anchorX, left, right), .11) : middle;
  const horizontal = Math.max(middleX - left, right - middleX);
  const padding = overviewHalfHeight * .045;
  const required = Math.max((horizontal + padding) / aspect, (top - bottom) * .63 + padding);
  const halfHeight = clamp(required, overviewHalfHeight / settings.maximumZoom, overviewHalfHeight / settings.minimumZoom);
  let middleY = (bottom + top) / 2 - halfHeight * .16;
  if (bedId === "rare" && contextPicks.length) {
    const members = new Set(picks.map(pick => pick.id));
    const halfWidth = halfHeight * aspect;
    const headroom = halfHeight * .035;
    const highestCenter = bottom + halfHeight - headroom;
    for (const pick of contextPicks) {
      if (members.has(pick.id)) continue;
      const crop = boundsFor(pick);
      if (crop.left < middleX - halfWidth || crop.right > middleX + halfWidth) continue;
      const centerForCrown = crop.top + headroom - halfHeight;
      // Lift the frame only when the neighboring crown and selected shelf can both fit.
      if (centerForCrown <= highestCenter) middleY = Math.max(middleY, centerForCrown);
    }
  }
  return { middleX, middleY, halfHeight };
}
