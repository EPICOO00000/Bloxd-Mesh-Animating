// The 3D view: the model, the ground, the code block and the handles that move
// things around.
//
// The view shows the model as it is at the time on the timeline: a part with
// keys is where its keys say it is. The handles work on the place, turn and
// size of the part itself, and the studio writes what they did into the model.

import * as THREE from '../vendor/three.module.min.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { TransformControls } from '../vendor/TransformControls.js';

import { localPose } from './motion.js';
import { atlasInfo, colourOf, facesOf } from './blocks.js';

const DEG = Math.PI / 180;
const GRID = 16;

/** A person of Bloxd, made of boxes: about 1.8 blocks tall. */
function personGeometry() {
  const group = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ color: 0x6b8cba });
  const part = (w, h, d, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), skin);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  part(0.5, 0.5, 0.5, 0, 1.55, 0); // head
  part(0.6, 0.75, 0.3, 0, 0.93, 0); // body
  part(0.2, 0.7, 0.2, -0.4, 1.05, 0); // arms
  part(0.2, 0.7, 0.2, 0.4, 1.05, 0);
  part(0.22, 0.7, 0.22, -0.18, 0.35, 0); // legs
  part(0.22, 0.7, 0.22, 0.18, 0.35, 0);
  return group;
}

/** The ground and the lines on it. The floor of the model is at 0. */
function makeGround(scene) {
  const grid = new THREE.GridHelper(GRID * 2, GRID * 2, 0x4a5a7a, 0x2b3348);
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  grid.position.y = -1;
  scene.add(grid);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(GRID * 2, GRID * 2),
    new THREE.MeshLambertMaterial({ color: 0x1b2231 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.001;
  scene.add(floor);
  return grid;
}

export function createViewport(container, handlers = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.classList.add('view-canvas');
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121722);
  scene.fog = new THREE.Fog(0x121722, 40, 110);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);
  camera.position.set(6, 4.5, 8);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  orbit.target.set(0, 0.5, 0);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.12;
  orbit.minDistance = 1.5;
  orbit.maxDistance = 90;

  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a2b26, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 0.85);
  sun.position.set(6, 10, 5);
  scene.add(sun);

  makeGround(scene);

  // The code block: the place the model stands in the game. Its top is the
  // floor of the model.
  const crate = new THREE.Group();
  const crateMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: 0x2f3b52 }),
  );
  crateMesh.position.y = -0.5;
  const crateEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({ color: 0x8fa6d6 }),
  );
  crateEdges.position.y = -0.5;
  crate.add(crateMesh, crateEdges);
  scene.add(crate);

  // The pictures of the blocks.
  const atlas = atlasInfo();
  let atlasTexture = null;
  const pictureCache = new Map();
  if (atlas) {
    atlasTexture = new THREE.TextureLoader().load(`assets/${atlas.atlas}`);
    atlasTexture.magFilter = THREE.NearestFilter;
    atlasTexture.minFilter = THREE.NearestFilter;
    atlasTexture.generateMipmaps = false;
    atlasTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const pictureOf = (name) => {
    if (!atlasTexture || !name) return null;
    if (pictureCache.has(name)) return pictureCache.get(name);
    const rect = atlas.textures[name];
    if (!rect) return null;
    const texture = atlasTexture.clone();
    texture.needsUpdate = true;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.repeat.set(atlas.tile / atlas.width, atlas.tile / atlas.height);
    texture.offset.set(rect[0] / atlas.width, 1 - (rect[1] + atlas.tile) / atlas.height);
    pictureCache.set(name, texture);
    return texture;
  };

  // The handles that move things around.
  const gizmo = new TransformControls(camera, renderer.domElement);
  const gizmoHelper = gizmo.getHelper();
  scene.add(gizmoHelper);
  gizmo.setSize(0.8);

  const holders = new Map(); // id of a node -> the object in the view
  const meshes = new Map(); // id of a node -> the mesh of a part
  const looks = new Map(); // id of a node -> how the part looked last time
  let model = null;
  let lastTime = 0;
  let selected = null;
  let mode = 'translate';
  let dragging = null;
  const start = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: new THREE.Vector3() };

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const downAt = { x: 0, y: 0 };

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downAt.x = e.clientX;
    downAt.y = e.clientY;
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (e.button !== 0) return;
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return; // a drag, not a click
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects([...meshes.values()], true);
    if (!hit.length) {
      handlers.onSelect?.(null);
      return;
    }
    let object = hit[0].object;
    while (object && !object.userData.nodeId) object = object.parent;
    handlers.onSelect?.(object ? object.userData.nodeId : null);
  });

  gizmo.addEventListener('dragging-changed', (e) => {
    orbit.enabled = !e.value;
    if (e.value) {
      const holder = holders.get(selected);
      if (holder) {
        start.pos.copy(holder.position);
        start.quat.copy(holder.quaternion);
        start.scale.copy(holder.scale);
      }
      handlers.onDragStart?.();
    } else {
      handlers.onDragEnd?.();
    }
  });
  gizmo.addEventListener('objectChange', () => {
    const holder = holders.get(selected);
    if (!holder || !handlers.onEdit) return;
    if (mode === 'rotate') {
      // The turn the handle made, put on the part.
      const delta = holder.quaternion.clone().multiply(start.quat.clone().invert());
      handlers.onEdit({ kind: 'rotate', delta: [delta.x, delta.y, delta.z, delta.w] });
      start.quat.copy(holder.quaternion);
    } else if (mode === 'scale') {
      const factor = [
        Math.abs(start.scale.x) > 1e-6 ? holder.scale.x / start.scale.x : 1,
        Math.abs(start.scale.y) > 1e-6 ? holder.scale.y / start.scale.y : 1,
        Math.abs(start.scale.z) > 1e-6 ? holder.scale.z / start.scale.z : 1,
      ];
      handlers.onEdit({ kind: 'size', factor });
      start.scale.copy(holder.scale);
    } else {
      const delta = holder.position.clone().sub(start.pos);
      handlers.onEdit({ kind: 'move', delta: [delta.x, delta.y, delta.z] });
      start.pos.copy(holder.position);
    }
  });

  /** The light of a part that lights up, the way the game has it. */
  function glowOf(node) {
    if (!node.emissive) return {};
    return {
      emissive: new THREE.Color(
        node.emissive[0] / 255,
        node.emissive[1] / 255,
        node.emissive[2] / 255,
      ),
      emissiveIntensity: 1,
    };
  }

  /** The mesh of a part, with the look it has in the game. */
  function buildMesh(node) {
    if (node.type === 'Person') {
      const group = personGeometry();
      group.userData.nodeId = node.id;
      group.traverse((o) => { o.userData.nodeId = node.id; });
      return group;
    }
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const blockName = node.type === 'BloxdBlock' ? node.blockName : node.texture;
    const faces = blockName ? facesOf(blockName) : null;
    let materials;
    if (faces) {
      const side = pictureOf(faces.s) || pictureOf(faces.t);
      const top = pictureOf(faces.t) || side;
      const bottom = pictureOf(faces.b) || side;
      if (side) {
        materials = [side, side, top, bottom, side, side]
          .map((map) => new THREE.MeshLambertMaterial({ map, ...glowOf(node) }));
      }
    }
    if (!materials) {
      const colour = node.type === 'BloxdBlock'
        ? colourOf(node.blockName)
        : (node.color || [200, 200, 200]);
      materials = new THREE.MeshLambertMaterial({
        color: new THREE.Color(colour[0] / 255, colour[1] / 255, colour[2] / 255),
        ...glowOf(node),
      });
    }
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.userData.nodeId = node.id;
    return mesh;
  }

  /** How a part looks: when this changes, the mesh is made again. */
  function lookOf(node) {
    return [
      node.type,
      node.blockName || '',
      node.texture || '',
      node.color ? node.color.join(',') : '',
      node.emissive ? node.emissive.join(',') : '',
      node.pose || '',
    ].join('|');
  }

  /** Puts the model in the view, at the time of the timeline. */
  function applyModel(time) {
    if (!model) return;
    const wanted = new Set(model.nodes.map((n) => n.id));
    for (const [id, holder] of holders) {
      if (!wanted.has(id)) {
        holder.parent?.remove(holder);
        holders.delete(id);
        meshes.delete(id);
        looks.delete(id);
      }
    }
    // The groups come first, so a part always finds its group.
    const ordered = [...model.nodes].sort((a, b) => {
      const depth = (n) => {
        let d = 0;
        let up = n.parent;
        while (up) {
          d += 1;
          up = model.nodes.find((x) => x.id === up)?.parent;
        }
        return d;
      };
      return depth(a) - depth(b);
    });
    for (const node of ordered) {
      let holder = holders.get(node.id);
      if (!holder) {
        holder = new THREE.Group();
        holder.userData.nodeId = node.id;
        holders.set(node.id, holder);
      }
      const parent = node.parent ? holders.get(node.parent) : null;
      const home = parent || scene;
      if (holder.parent !== home) home.add(holder);
      if (node.kind === 'part') {
        const look = lookOf(node);
        let mesh = meshes.get(node.id);
        if (!mesh || looks.get(node.id) !== look) {
          if (mesh) {
            holder.remove(mesh);
            mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
          }
          mesh = buildMesh(node);
          meshes.set(node.id, mesh);
          looks.set(node.id, look);
          holder.add(mesh);
        }
      }
      if (dragging === node.id) continue; // the handles are holding it
      const pose = localPose(node, time);
      holder.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
      holder.rotation.set(pose.rot[0] * DEG, pose.rot[1] * DEG, pose.rot[2] * DEG, 'XYZ');
      const size = pose.size;
      holder.scale.set(size[0], size[1], size[2]);
    }
  }

  function select(id) {
    selected = id;
    const holder = id ? holders.get(id) : null;
    if (holder) gizmo.attach(holder);
    else gizmo.detach();
  }

  /**
   * Puts the camera so that the whole model can be seen.
   *
   * It is a plain function and not a method of what is given back, so that
   * the small pictures can use it as well.
   */
  function frame() {
    const box = new THREE.Box3();
    let any = false;
    for (const holder of holders.values()) {
      const mesh = meshes.get(holder.userData.nodeId);
      if (!mesh) continue;
      box.expandByObject(mesh);
      any = true;
    }
    if (!any) {
      camera.position.set(6, 4.5, 8);
      orbit.target.set(0, 0.5, 0);
      orbit.update();
      return;
    }
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 0.8);
    const distance = radius / Math.sin((camera.fov * DEG) / 2) + radius;
    const direction = camera.position.clone().sub(orbit.target).normalize();
    orbit.target.copy(centre);
    camera.position.copy(centre).add(direction.multiplyScalar(distance));
    orbit.update();
  }

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    orbit.update();
    renderer.render(scene, camera);
  };
  loop();

  return {
    /** The model to show. */
    setModel(next) {
      model = next;
      applyModel(lastTime);
    },
    /** Shows the model at a moment of the timeline. */
    setTime(time) {
      lastTime = time;
      applyModel(time);
    },
    /** The part that is picked. */
    setSelected(id) {
      select(id);
    },
    /** The handle that is used: move, turn or resize. */
    setMode(next) {
      mode = next;
      gizmo.setMode(next === 'size' ? 'scale' : next);
    },
    /** The handles do not move with the mouse while a drag is on. */
    setDragging(id) {
      dragging = id;
    },
    /** The picture of the view, for a small picture of the model. */
    screenshot() {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },
    /**
     * A small picture of another model, for a card in a window.
     *
     * The model is shown for a moment to have its picture taken, and the
     * view is put back exactly as it was afterwards.
     */
    preview(other, width = 300, height = 220) {
      const wasModel = model;
      const wasTime = lastTime;
      const wasCamera = camera.position.clone();
      const wasTarget = orbit.target.clone();
      const wasSelected = selected;
      try {
        crate.visible = false;      // the code block is not part of the picture
        select(null);               // the handles let go of the part
        model = other;
        applyModel(0);
        // The places of the parts have just changed, so the world has to
        // know where they are before the model can be measured.
        scene.updateMatrixWorld(true);
        frame();
        renderer.render(scene, camera);
        const small = document.createElement('canvas');
        small.width = width;
        small.height = height;
        small.getContext('2d').drawImage(renderer.domElement, 0, 0, width, height);
        return small.toDataURL('image/png');
      } finally {
        crate.visible = true;
        model = wasModel;
        camera.position.copy(wasCamera);
        orbit.target.copy(wasTarget);
        orbit.update();
        applyModel(wasTime);
        select(wasSelected);
      }
    },
    /** Looks at the whole model. */
    focus() {
      frame();
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      orbit.dispose();
      gizmo.dispose();
      renderer.dispose();
    },
  };
}
