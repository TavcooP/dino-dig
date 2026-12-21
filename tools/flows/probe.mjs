export default async (H) => {
  await H.skipDialogs(2, 1500);
  const r = await H.ev(async () => {
    const THREE = await import('three');
    const g = window.__game, scene = g.scene || g.world.scene, cam = g.camera;
    cam.updateMatrixWorld();
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const rows = {};
    const sphere = new THREE.Sphere();
    scene.traverseVisible((o) => {
      if (!o.isMesh && !o.isPoints && !o.isLine) return;
      let p = o, path = [];
      while (p && p !== scene && path.length < 3) { path.unshift(p.name || p.type); p = p.parent; }
      const key = (o.isInstancedMesh ? 'I:' : o.isSkinnedMesh ? 'S:' : 'M:') + path.slice(0, 2).join('/');
      const geo = o.geometry;
      const tri = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      const inst = o.isInstancedMesh ? o.count : (geo.isInstancedBufferGeometry ? geo.instanceCount : 1);
      let inView = true;
      if (o.frustumCulled && geo.boundingSphere !== undefined) {
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        if (o.isInstancedMesh && o.boundingSphere === null) o.computeBoundingSphere?.();
        sphere.copy(o.isInstancedMesh && o.boundingSphere ? o.boundingSphere : geo.boundingSphere).applyMatrix4(o.matrixWorld);
        inView = fr.intersectsSphere(sphere);
      }
      const row = rows[key] ||= { n: 0, view: 0, tris: 0, shadow: 0 };
      row.n++; if (inView) { row.view++; row.tris += tri * inst; }
      if (o.castShadow) row.shadow++;
    });
    return Object.entries(rows).sort((a, b) => b[1].view - a[1].view).slice(0, 40).map(([k, v]) => `${k}  n=${v.n} view=${v.view} cast=${v.shadow} tris=${Math.round(v.tris)}`).join('\n');
  });
  H.logs.push(r);
};
