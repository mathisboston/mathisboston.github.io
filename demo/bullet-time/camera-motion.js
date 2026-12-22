import * as THREE from 'three';

const vertical = new THREE.Vector3(0, 1, 0);

// Start with the source camera at the origin, looking down -Z. Rotate only as
// much as needed to keep the chosen source ray aimed at the same scene point.
export function moveCamera(camera, pivot, trajectory, amount, orbitRadius = 1) {
  const depth = -pivot.z;
  if (trajectory === 'orbit') {
    const angle = Math.PI * 2 * amount;
    const r = 1 + (orbitRadius - 1) * Math.sin(Math.PI * amount);
    camera.position.copy(pivot).add(pivot.clone().negate().multiplyScalar(r).applyAxisAngle(vertical, angle));
    camera.quaternion.setFromAxisAngle(vertical, angle);
    return;
  } else if (trajectory === 'arc') {
    const angle = .12 * amount;
    camera.position.copy(pivot).add(pivot.clone().negate().applyAxisAngle(vertical, angle));
    camera.position.y += depth * .025 * Math.abs(amount);
  } else if (trajectory === 'dolly') {
    camera.position.set(depth * .02 * amount, depth * .015 * amount, -depth * .14 * amount);
  } else {
    camera.position.set(depth * .09 * amount, 0, 0);
  }
  camera.quaternion.setFromUnitVectors(
    pivot.clone().normalize(), pivot.clone().sub(camera.position).normalize());
}

export function anchorProjection(camera, zoom, u, v) {
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  // Zoom/crop around the selected subject, preserving its original screen
  // location rather than recentering the image when a pivot is picked.
  camera.projectionMatrix.elements[8] = (2 * u - 1) * (zoom - 1);
  camera.projectionMatrix.elements[9] = (1 - 2 * v) * (zoom - 1);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
