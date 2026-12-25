import { AGENTS, layoutLabels } from "./model.mjs";

// Framework-neutral WebGL Animated Executive Boardroom.
// Renders the photorealistic Pixar-style seated-executives boardroom (daylight & twilight)
// inside a synchronized 3D perspective stage with:
// - Smooth interactive drag-to-look-around parallax & spotlight executive zoom
// - Animated 3D holographic command core & live KPI bars hovering above the oak table
// - Seated-character interactive hitboxes & animated speaking/focus pulse rings
// - Directional animated 3D task-handoff arcs flying directly between seated executives
// - Ambient architectural light motes & breathing pendant glow
export function createStudio(
  THREE,
  canvas,
  {
    onSelect = (_id) => {},
    onProject = (_positions) => {},
    onTransfer = (_transfer) => {},
    reducedMotion = false,
  } = {},
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 80);

  // Subtle lighting for the 3D holographic core & handoff packets
  scene.add(new THREE.HemisphereLight("#fff8eb", "#1a2238", 1.35));
  const keyLight = new THREE.DirectionalLight("#fff2dd", 1.8);
  keyLight.position.set(4, 8, 9);
  scene.add(keyLight);

  // 16:9 Realistic Seated-Executives Boardroom Stage Plane
  const STAGE_W = 16;
  const STAGE_H = 9;
  const toStage = (u, v, z = 0) =>
    new THREE.Vector3((u - 0.5) * STAGE_W, (0.5 - v) * STAGE_H, z);

  const stageMat = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0,
  });
  const stageMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(STAGE_W, STAGE_H),
    stageMat,
  );
  stageMesh.position.set(0, 0, 0);
  scene.add(stageMesh);

  const texLoader = new THREE.TextureLoader();
  const textures = { dark: null, light: null };
  let currentTheme = "dark";

  const applyStageTexture = (mode) => {
    const tex = textures[mode];
    if (tex) {
      stageMat.map = tex;
      stageMat.opacity = 1;
      stageMat.needsUpdate = true;
      if (!disposed) render(performance.now());
    }
  };

  for (const [mode, url] of [
    ["dark", "/backgrounds/boardroom-night.jpg"],
    ["light", "/backgrounds/boardroom-day.jpg"],
  ]) {
    texLoader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        textures[mode] = tex;
        if (currentTheme === mode) applyStageTexture(mode);
      },
      undefined,
      () => {},
    );
  }

  // Exact pixel-locked coordinates of the 5 seated Pixar executives in boardroom-day/night.jpg
  const SEAT_COORDS = {
    hr: { head: [0.195, 0.46], focus: [0.195, 0.54], table: [0.305, 0.74] },
    finance: { head: [0.325, 0.44], focus: [0.325, 0.50], table: [0.385, 0.65] },
    ceo: { head: [0.5, 0.45], focus: [0.5, 0.50], table: [0.5, 0.625] },
    marketing: { head: [0.68, 0.45], focus: [0.68, 0.51], table: [0.615, 0.65] },
    operations: { head: [0.805, 0.45], focus: [0.805, 0.53], table: [0.695, 0.74] },
  };
  const OWNER_UV = [0.5, 0.765];

  const basic = (color, opacity = 1, extra = {}) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 1,
      ...extra,
    });
  const std = (color, metalness = 0.55, roughness = 0.25, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });

  // Central Holographic Startup Command Hub hovering over the open center of the oak table
  const owner = new THREE.Group();
  owner.position.copy(toStage(OWNER_UV[0], OWNER_UV[1], 0.55));
  scene.add(owner);

  const holoBaseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.88, 0.022, 12, 64),
    basic("#ed9e59", 0.82),
  );
  holoBaseRing.rotation.x = Math.PI * 0.42;
  owner.add(holoBaseRing);

  const holoInnerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.018, 12, 56),
    basic("#e9bcb9", 0.85),
  );
  holoInnerRing.rotation.x = Math.PI * 0.42;
  holoInnerRing.position.y = 0.08;
  owner.add(holoInnerRing);

  const holoGlowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.84, 48),
    basic("#a34054", 0.18, { side: THREE.DoubleSide }),
  );
  holoGlowDisc.rotation.x = Math.PI * 0.42;
  owner.add(holoGlowDisc);

  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 1),
    std("#ed9e59", 0.72, 0.2, { emissive: "#a34054", emissiveIntensity: 0.4 }),
  );
  core.position.set(0, 0.42, 0.12);
  owner.add(core);

  const orbit = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.014, 10, 48),
    basic("#e9bcb9", 0.9),
  );
  orbit.position.copy(core.position);
  orbit.rotation.x = 0.65;
  owner.add(orbit);

  // 5 live animated holographic KPI bars flanking the Founder Hub
  const holoBars = [];
  const barColors = ["#e9bcb9", "#ed9e59", "#a34054", "#662249", "#f4b47a"];
  for (let i = 0; i < 5; i++) {
    const angle = ((i - 2) / 4.2) * Math.PI * 0.85;
    const bx = Math.sin(angle) * 0.66;
    const by = 0.14;
    const bz = Math.cos(angle) * 0.16;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.32, 0.065),
      basic(barColors[i], 0.78),
    );
    bar.position.set(bx, by, bz);
    owner.add(bar);
    holoBars.push({ mesh: bar, phase: i * 1.15, baseY: by });
  }

  // Animated Overhead Architectural Ring Pendant Shimmer
  const pendantGlow = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.035, 10, 64),
    basic("#ffe7be", 0.36),
  );
  pendantGlow.position.copy(toStage(0.5, 0.165, 0.22));
  pendantGlow.rotation.x = Math.PI * 0.43;
  scene.add(pendantGlow);

  // Ambient Floating Architectural Light Motes (sunbeams in day / warm bokeh in twilight)
  const MOTE_COUNT = 34;
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const motePhases = new Float32Array(MOTE_COUNT);
  for (let i = 0; i < MOTE_COUNT; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * 14.2;
    motePositions[i * 3 + 1] = (Math.random() - 0.42) * 7.2;
    motePositions[i * 3 + 2] = 0.3 + Math.random() * 1.1;
    motePhases[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    color: "#e7c99b",
    size: 0.09,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  // Interactive Seated-Executive Beacons, Hitboxes & Speaking Waves
  const agents = new Map();
  for (const agent of AGENTS) {
    const coord = SEAT_COORDS[agent.id] || SEAT_COORDS.ceo;
    const group = new THREE.Group();
    group.userData.agent = agent.id;
    scene.add(group);

    // Invisible click target directly over the seated Pixar character
    const hitPos = toStage(coord.focus[0], coord.focus[1], 0.35);
    const hitbox = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 24),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hitbox.position.copy(hitPos);
    hitbox.userData.agent = agent.id;
    group.add(hitbox);

    // Refined table-surface luminous seat beacon in front of the executive's laptop
    const tablePos = toStage(coord.table[0], coord.table[1], 0.38);
    const beacon = new THREE.Group();
    beacon.position.copy(tablePos);
    beacon.userData.agent = agent.id;
    group.add(beacon);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.024, 10, 40),
      basic(agent.color, 0.65),
    );
    halo.rotation.x = Math.PI * 0.42;
    beacon.add(halo);

    const pulseRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.016, 10, 40),
      basic(agent.color, 0.42),
    );
    pulseRing.rotation.x = Math.PI * 0.42;
    beacon.add(pulseRing);

    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 14, 12),
      basic(agent.color, 0.92),
    );
    dot.position.set(0, 0.04, 0.04);
    beacon.add(dot);

    // Subtle speaking / selection arc above shoulder when active
    const headPos = toStage(coord.head[0], coord.head[1] - 0.14, 0.32);
    const speakRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.022, 10, 48),
      basic(agent.color, 0.0),
    );
    speakRing.position.copy(toStage(coord.head[0], coord.head[1] + 0.01, 0.28));
    group.add(speakRing);

    agents.set(agent.id, {
      group,
      halo,
      pulseRing,
      dot,
      speakRing,
      tablePos,
      headPos,
      focusPos: hitPos,
      phase: Math.random() * Math.PI * 2,
    });
  }

  // Always-visible luminous collaboration wiring connecting CEO <-> all 4 departments
  // across the conference table, with subtle traveling ambient message pulses.
  const ambientConduits = [];
  const conduitPairs = [
    ["ceo", "finance", "#35d0c2"],
    ["ceo", "marketing", "#e98275"],
    ["ceo", "hr", "#63a9ef"],
    ["ceo", "operations", "#ed9e59"],
    ["finance", "marketing", "#e9bcb9"],
    ["hr", "operations", "#e9bcb9"],
  ];
  for (let i = 0; i < conduitPairs.length; i++) {
    const [fromId, toId, hex] = conduitPairs[i];
    const fromAgent = agents.get(fromId);
    const toAgent = agents.get(toId);
    if (!fromAgent || !toAgent) continue;
    const p0 = fromAgent.tablePos.clone().add(new THREE.Vector3(0, 0.08, 0.08));
    const p2 = toAgent.tablePos.clone().add(new THREE.Vector3(0, 0.08, 0.08));
    const p1 = p0.clone().lerp(p2, 0.5);
    p1.y += 0.58;
    p1.z += 0.42;
    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 32, 0.016, 8, false),
      basic(hex, 0.32),
    );
    scene.add(tube);
    const pulse = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 12, 10),
      basic(hex, 0.85),
    );
    scene.add(pulse);
    ambientConduits.push({ curve, tube, pulse, phase: i * 0.21, speed: 0.24 + (i % 3) * 0.05 });
  }

  let visible = true;
  let solo = null;
  let selected = "ceo";
  let transfer = null;
  let ended = false;
  let animation = null;
  let disposed = false;
  let yaw = 0;
  let pitch = 0;
  let targetYaw = 0;
  let targetPitch = 0;
  let follow = false;
  let immersive = false;
  let drag = null;
  let didDrag = false;
  const currentLookAt = new THREE.Vector3(0, 0, 0);
  const desiredLookAt = new THREE.Vector3(0, 0, 0);
  const currentCamPos = new THREE.Vector3(0, 0, 12);
  const desiredCamPos = new THREE.Vector3(0, 0, 12);
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  const coverDistance = (aspect) => {
    const safeAspect = Math.max(aspect || 16 / 9, 0.55);
    const fovRad = (camera.fov * Math.PI) / 180;
    const halfTan = Math.tan(fovRad / 2);
    const distH = STAGE_H / 2 / halfTan;
    const distW = STAGE_W / 2 / (halfTan * safeAspect);
    if (safeAspect < 16 / 9) {
      // On narrow/portrait viewports, pull back enough to keep all 5 seated executives
      // (spanning ~82% of stage width) visible instead of cropping HR & Operations off-screen.
      const fitExecutives = (STAGE_W * 0.84) / 2 / (halfTan * safeAspect);
      return Math.min(distW * 0.96, Math.max(distH * 0.91, fitExecutives));
    }
    // Landscape: slightly closer than exact cover so gentle parallax never reveals edges
    return Math.min(distH, distW) * 0.91;
  };

  const projects = () => {
    const values = {};
    for (const a of AGENTS) {
      const item = agents.get(a.id);
      if (!item) continue;
      const v = item.headPos.clone().project(camera);
      values[a.id] = [
        (v.x * 0.5 + 0.5) * canvas.clientWidth,
        (-v.y * 0.5 + 0.5) * canvas.clientHeight,
      ];
    }
    const ov = owner.position.clone().add(new THREE.Vector3(0, 0.65, 0)).project(camera);
    values.owner = [
      (ov.x * 0.5 + 0.5) * canvas.clientWidth,
      (-ov.y * 0.5 + 0.5) * canvas.clientHeight,
    ];
    onProject(layoutLabels(values, canvas.clientWidth, canvas.clientHeight));
  };

  const computeDesiredCamera = () => {
    const baseDist = coverDistance(camera.aspect || 16 / 9);
    if (solo && agents.has(solo)) {
      const target = agents.get(solo).focusPos;
      // Clamp lookAt so zoomed view stays cleanly inside the boardroom frame
      desiredLookAt.set(
        Math.max(-3.6, Math.min(3.6, target.x * 0.72)),
        Math.max(-1.4, Math.min(1.4, target.y * 0.65)),
        0,
      );
      const zoomDist = baseDist * 0.66;
      desiredCamPos.set(
        desiredLookAt.x + Math.sin(yaw) * 1.1,
        desiredLookAt.y + pitch * 0.7,
        zoomDist,
      );
    } else {
      desiredLookAt.set(0, 0, 0);
      const dist = immersive ? baseDist * 0.96 : baseDist;
      desiredCamPos.set(Math.sin(yaw) * 1.55, pitch * 0.9, dist);
    }
  };

  function resize() {
    if (disposed) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    computeDesiredCamera();
    currentLookAt.copy(desiredLookAt);
    currentCamPos.copy(desiredCamPos);
    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookAt);
    render(performance.now());
  }

  const endpoints = (id) => {
    if (id === "owner") return owner.position.clone().add(new THREE.Vector3(0, 0.42, 0.14));
    const item = agents.get(id) || agents.get("ceo");
    return item.tablePos.clone().add(new THREE.Vector3(0, 0.14, 0.08));
  };

  const statusColor = (status) => {
    if (["rejected", "failed", "blocked", "cancelled"].includes(status)) return "#f07878";
    if (["pending_approval", "needs_changes", "pending_ceo_review"].includes(status)) return "#f2b866";
    if (["executed", "verified_complete"].includes(status)) return "#36c99a";
    if (["approved", "auto_approved"].includes(status)) return "#35d0c2";
    return "#7667f8";
  };

  const clearTransfer = () => {
    if (!transfer) return;
    scene.remove(transfer.group);
    transfer.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    transfer = null;
  };

  const playTransfer = (item) => {
    clearTransfer();
    if (!item) {
      if (!disposed) render(performance.now());
      return;
    }
    const from = endpoints(item.sender);
    const to = endpoints(item.receiver);
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 1.25;
    mid.z += 0.9;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const color = statusColor(item.status);
    const group = new THREE.Group();

    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 44, 0.045, 10, false),
      basic(color, 0.88),
    );
    group.add(tube);

    const glowTube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 44, 0.11, 10, false),
      basic(color, 0.24),
    );
    group.add(glowTube);

    for (const p of [0.35, 0.65, 0.92]) {
      const dir = curve.getTangent(p).normalize();
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.28, 12),
        basic(color, 0.96),
      );
      cone.position.copy(curve.getPoint(p));
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      group.add(cone);
    }

    const packet = new THREE.Group();
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 14),
      basic("#ffffff", 0.96),
    );
    const orbHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 14),
      basic(color, 0.42),
    );
    packet.add(orb, orbHalo);
    group.add(packet);

    scene.add(group);
    ended = false;
    transfer = {
      ...item,
      group,
      curve,
      packet,
      start: performance.now(),
      duration: 2100,
    };
    onTransfer({ ...item, stage: "sending" });
    if (!disposed) render(performance.now());
  };

  function render(now) {
    if (disposed) return;
    const t = now * 0.001;

    // Smooth camera interpolation for parallax & executive spotlight zoom
    yaw += (targetYaw - yaw) * (reducedMotion ? 1 : 0.09);
    pitch += (targetPitch - pitch) * (reducedMotion ? 1 : 0.09);
    computeDesiredCamera();
    if (reducedMotion) {
      currentLookAt.copy(desiredLookAt);
      currentCamPos.copy(desiredCamPos);
    } else {
      currentLookAt.lerp(desiredLookAt, 0.085);
      currentCamPos.lerp(desiredCamPos, 0.085);
    }

    // Subtle organic breathing motion on Holographic Table Core & KPI bars
    if (!reducedMotion) {
      holoBaseRing.rotation.z = t * 0.22;
      holoInnerRing.rotation.z = -t * 0.45;
      core.rotation.y = t * 0.85;
      core.position.y = 0.42 + Math.sin(t * 2.1) * 0.045;
      orbit.position.y = core.position.y;
      orbit.rotation.z = -t * 0.9;
      pendantGlow.material.opacity = 0.28 + Math.sin(t * 1.4) * 0.09;

      for (const bar of holoBars) {
        const sy = 0.55 + Math.sin(t * 2.2 + bar.phase) * 0.35 + 0.35;
        bar.mesh.scale.y = sy;
        bar.mesh.position.y = bar.baseY + (sy - 1) * 0.12;
      }

      const posAttr = moteGeo.getAttribute("position");
      for (let i = 0; i < MOTE_COUNT; i++) {
        const ph = motePhases[i];
        const y = posAttr.getY(i) + Math.sin(t * 0.55 + ph) * 0.0022;
        posAttr.setY(i, y > 4.2 ? -3.4 : y);
      }
      posAttr.needsUpdate = true;
    }

    // Ambient collaboration conduits connecting CEO and all departments
    for (const c of ambientConduits) {
      c.tube.material.opacity = transfer ? 0.18 : 0.36;
      const u = reducedMotion ? 0.5 : (t * c.speed + c.phase) % 1;
      c.pulse.position.copy(c.curve.getPoint(u));
      c.pulse.visible = !transfer;
    }

    // Seated-executive beacons & active speaking waves
    for (const [id, item] of agents.entries()) {
      const isSelected = id === selected;
      const isTransferring =
        transfer && (transfer.sender === id || transfer.receiver === id);
      const active = isSelected || isTransferring;
      item.halo.material.opacity = active ? 0.95 : 0.42;
      const pulse = reducedMotion ? 1.08 : 1.0 + ((t * 0.9 + item.phase) % 1) * 0.62;
      item.pulseRing.scale.setScalar(active ? pulse : 0.92);
      item.pulseRing.material.opacity = active
        ? Math.max(0, 0.65 * (1 - ((t * 0.9 + item.phase) % 1)))
        : 0.12;
      item.dot.scale.setScalar(active ? (reducedMotion ? 1.2 : 1.15 + Math.sin(t * 4) * 0.14) : 0.85);
      item.speakRing.material.opacity = active
        ? reducedMotion
          ? 0.45
          : 0.28 + Math.sin(t * 3.2) * 0.16
        : 0;
      item.speakRing.scale.setScalar(
        active && !reducedMotion ? 1.0 + Math.sin(t * 3.2) * 0.045 : 1,
      );
    }

    // Transfer packet travel
    if (transfer) {
      const progress = reducedMotion
        ? 0.68
        : Math.min(1, (now - transfer.start) / transfer.duration);
      const pos = transfer.curve.getPoint(progress);
      transfer.packet.position.copy(pos);
      if (follow && !reducedMotion) {
        currentLookAt.lerp(pos.clone().multiplyScalar(0.35), 0.06);
      }
      if (progress >= 1 && !ended) {
        ended = true;
        onTransfer({ ...transfer, stage: "arrived" });
      }
    }

    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookAt);
    renderer.render(scene, camera);
    projects();
  }

  function loop(now) {
    if (disposed) return;
    if (visible) render(now);
    animation = requestAnimationFrame(loop);
  }

  const down = (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: targetYaw, pitch: targetPitch };
    didDrag = false;
  };
  const move = (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) didDrag = true;
      targetYaw = Math.max(-0.22, Math.min(0.22, drag.yaw - dx * 0.0012));
      targetPitch = Math.max(-0.1, Math.min(0.1, drag.pitch + dy * 0.0008));
      return;
    }
    // Subtle hover parallax when pointer glides across the boardroom
    if (!reducedMotion && !solo) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        targetYaw = -nx * 0.075;
        targetPitch = ny * 0.035;
      }
    }
  };
  const leave = () => {
    drag = null;
    if (!solo) {
      targetYaw = 0;
      targetPitch = 0;
    }
  };
  const up = (e) => {
    if (!drag) return;
    drag = null;
    if (didDrag) return;
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(
      Array.from(agents.values()).map((a) => a.group),
      true,
    );
    let obj = hits[0]?.object;
    while (obj && !obj.userData.agent) obj = obj.parent;
    if (obj?.userData.agent) onSelect(obj.userData.agent);
  };

  canvas.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  canvas.addEventListener("pointerleave", leave);

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  animation = requestAnimationFrame(loop);

  return {
    setTheme(mode) {
      currentTheme = mode === "light" ? "light" : "dark";
      applyStageTexture(currentTheme);
      moteMat.color.set(currentTheme === "light" ? "#fff6de" : "#e7c99b");
      moteMat.opacity = currentTheme === "light" ? 0.52 : 0.44;
      pendantGlow.material.color.set(
        currentTheme === "light" ? "#fff5d8" : "#ffe0a8",
      );
      if (!disposed) render(performance.now());
    },
    setReducedMotion(value) {
      reducedMotion = !!value;
      if (reducedMotion) {
        targetYaw = 0;
        targetPitch = 0;
      }
      if (!disposed) render(performance.now());
    },
    setVisible(value) {
      visible = !!value;
    },
    showOnly(id) {
      solo = id || null;
      if (!solo) {
        targetYaw = 0;
        targetPitch = 0;
      }
      computeDesiredCamera();
      if (!disposed) render(performance.now());
    },
    select(id) {
      selected = id || "ceo";
      if (!disposed) render(performance.now());
    },
    playTransfer,
    setImmersive(value) {
      immersive = !!value;
      resize();
    },
    follow(value) {
      follow = !!value;
    },
    resetCamera() {
      targetYaw = 0;
      targetPitch = 0;
      yaw = 0;
      pitch = 0;
      solo = null;
      resize();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(animation);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointerleave", leave);
      clearTransfer();
      textures.dark?.dispose();
      textures.light?.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material?.dispose();
      });
      renderer.dispose();
    },
  };
}
