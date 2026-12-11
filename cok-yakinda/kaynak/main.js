import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector2, Vector3, Color,
  LatheGeometry, CylinderGeometry, SphereGeometry, BoxGeometry, PlaneGeometry,
  MeshStandardMaterial, ShadowMaterial, ShaderMaterial, HemisphereLight,
  DirectionalLight, PointLight, AdditiveBlending, NormalBlending, BufferGeometry,
  BufferAttribute, Points, Raycaster, PCFSoftShadowMap, SRGBColorSpace, ACESFilmicToneMapping,
  MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture, RepeatWrapping, PMREMGenerator,
  NeutralToneMapping, CustomBlending, OneFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BG_DAY = 0xf5f2eb;
const $ = (s) => document.querySelector(s);
const hint = $('#hint'), count = $('#count'), btn = $('#lightBtn');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const canvas = $('#scene');

let renderer;
try {
  renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch (e) { renderer = null; }
if (!renderer || !renderer.getContext()) {
  document.documentElement.classList.add('nogl');
} else {
  start();
}

function start() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  scene.background = new Color(BG_DAY);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  // Procedural textures: fine wax grain, plaster/stone, soft contact shadow
  function noiseTex(size, amp, blobs) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const x = cv.getContext('2d'); const img = x.createImageData(size, size);
    for (let i = 0; i < size * size; i++) { const v = 128 + (Math.random() - 0.5) * amp; img.data.set([v, v, v, 255], i * 4); }
    x.putImageData(img, 0, 0);
    for (let i = 0; i < blobs; i++) {
      const r = 2 + Math.random() * size * 0.04, px = Math.random() * size, py = Math.random() * size;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      const d = Math.random() < 0.5 ? '0,0,0' : '255,255,255';
      g.addColorStop(0, `rgba(${d},0.10)`); g.addColorStop(1, `rgba(${d},0)`);
      x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
    }
    const t = new CanvasTexture(cv); t.wrapS = t.wrapT = RepeatWrapping; return t;
  }
  const waxGrain = noiseTex(256, 40, 260); waxGrain.repeat.set(3, 3);
  const stone = noiseTex(512, 26, 900); stone.repeat.set(2, 2);
  const blobTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const x = cv.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(40,30,20,0.55)'); g.addColorStop(0.45, 'rgba(40,30,20,0.25)'); g.addColorStop(1, 'rgba(40,30,20,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new CanvasTexture(cv);
  })();
  const haloTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const x = cv.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,170,90,0.55)'); g.addColorStop(0.18, 'rgba(255,140,60,0.22)'); g.addColorStop(0.5, 'rgba(255,120,40,0.06)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; return t;
  })();
  function contact(r, y = 0.003) {
    const m = new Mesh(new PlaneGeometry(r * 2, r * 2), new MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 1; return m;
  }
  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  const world = new Group();
  scene.add(world);

  // Light
  const hemi = new HemisphereLight(0xfffaf0, 0xcfc6b4, 0.9);
  scene.add(hemi);
  const sun = new DirectionalLight(0xfff4e6, 2.2);
  sun.position.set(-3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  sun.shadow.camera.left = -3; sun.shadow.camera.right = 3;
  sun.shadow.camera.top = 3; sun.shadow.camera.bottom = -3;
  sun.shadow.radius = 6; sun.shadow.bias = -0.0008;
  scene.add(sun);

  const floor = new Mesh(new PlaneGeometry(20, 20), new ShadowMaterial({ opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  world.add(floor);

  const wax = (topY) => {
    const m = new MeshPhysicalMaterial({
      color: 0xf2ece0, roughness: 0.62, metalness: 0, sheen: 0.6, sheenRoughness: 0.8, sheenColor: new Color(0xfff1dc),
      clearcoat: 0.08, clearcoatRoughness: 0.6, bumpMap: waxGrain, bumpScale: 0.35
    });
    const glow = { value: 0 };
    m.userData.glow = glow;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uGlow = glow; sh.uniforms.uTop = { value: topY };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLy;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLy = position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLy; uniform float uGlow, uTop;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float d = max(0., uTop - vLy);
          float sss = exp(-d * 5.5) * 1.6 + exp(-d * 1.3) * 0.18;
          totalEmissiveRadiance += vec3(1.0, 0.52, 0.2) * uGlow * sss;`);
    };
    return m;
  };

  // Wavy plinth, like the ribbed tray in the La Vionne photo
  {
    const g = new CylinderGeometry(1, 1, 0.12, 128, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const r = 1 + 0.035 * Math.sin(a * 9);
      p.setXYZ(i, x * r * 1.55, p.getY(i), z * r * 0.85);
    }
    g.computeVertexNormals();
    const m = new Mesh(g, new MeshStandardMaterial({ color: 0xe6e2da, roughness: 0.92, bumpMap: stone, bumpScale: 0.9, roughnessMap: stone }));
    world.add(contact(1.9, 0.002)).children.at(-1).scale.set(0.95, 0.55, 1);
    m.position.y = 0.06; m.castShadow = m.receiveShadow = true;
    world.add(m);
  }

  // Candles
  const candles = [];
  function addCandle(mesh, x, z, wickY, scale = 1) {
    const grp = new Group();
    grp.add(mesh);
    mesh.castShadow = mesh.receiveShadow = true;
    const wick = new Mesh(new CylinderGeometry(0.012, 0.014, 0.09, 6), new MeshStandardMaterial({ color: 0x2b2620, roughness: 1 }));
    wick.position.y = wickY + 0.035;
    wick.rotation.z = 0.12;
    grp.add(wick);
    const ember = new Mesh(new SphereGeometry(0.016, 10, 8), new MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0, toneMapped: false }));
    ember.position.y = wickY + 0.075;
    grp.add(ember);
    const flame = makeFlame(1);
    flame.position.y = wickY + 0.16;
    grp.add(flame);
    const halo = new Mesh(new PlaneGeometry(1.4, 1.4), new MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
    halo.position.y = wickY + 0.18; halo.renderOrder = 9;
    grp.add(halo);
    const light = new PointLight(0xff9a48, 0, 6, 1.6);
    light.position.y = wickY + 0.2;
    grp.add(light);
    grp.position.set(x, 0.12, z);
    grp.scale.setScalar(scale);
    world.add(grp);
    const c = { grp, mesh, flame, light, ember, halo, on: 0, target: 0, tip: new Vector3(), wickY, glow: Math.random() * 10 };
    mesh.userData.candle = c;
    candles.push(c);
    return c;
  }

  // 1. Tall ribbed pillar with a pointed top
  {
    const pts = [new Vector2(0, 0)];
    const R = 0.3, H = 1.45;
    pts.push(new Vector2(R, 0));
    for (let i = 1; i <= 20; i++) pts.push(new Vector2(R, (H * i) / 20));
    for (let i = 1; i <= 10; i++) {
      const t = i / 10;
      pts.push(new Vector2(R * Math.cos(t * Math.PI / 2) ** 0.8, H + 0.22 * Math.sin(t * Math.PI / 2)));
    }
    const g = new LatheGeometry(pts, 144);
    ribs(g, 22, 0.05, H);
    addCandle(new Mesh(g, wax(H + 0.22)), -0.62, 0.05, H + 0.22).grp.add(contact(0.55));
  }
  // 2. Bubble candle
  {
    const g = new SphereGeometry(0.34, 96, 64);
    const p = g.attributes.position;
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const th = Math.atan2(v.z, v.x), ph = Math.acos(Math.max(-1, Math.min(1, v.y / 0.34)));
      const b = Math.abs(Math.sin(th * 4) * Math.sin(ph * 4));
      v.multiplyScalar(1 + 0.09 * Math.sqrt(b));
      p.setXYZ(i, v.x, v.y * 0.92, v.z);
    }
    g.computeVertexNormals();
    g.translate(0, 0.3, 0);
    addCandle(new Mesh(g, wax(0.62)), 0.2, 0.42, 0.62).grp.add(contact(0.62));
  }
  // 3. Twisted taper on a holder
  {
    const pts = [new Vector2(0, 0)];
    const H = 1.35;
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      pts.push(new Vector2(0.085 - 0.02 * t, t * H));
    }
    pts.push(new Vector2(0.03, H + 0.05), new Vector2(0, H + 0.06));
    const g = new LatheGeometry(pts, 64);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const r = 1 + 0.32 * Math.cos(3 * a + y * 14) * Math.min(1, (H + 0.05 - y) * 8);
      p.setXYZ(i, x * r, y, z * r);
    }
    g.computeVertexNormals();
    const holder = new Mesh(new LatheGeometry([
      new Vector2(0, 0), new Vector2(0.2, 0), new Vector2(0.21, 0.03), new Vector2(0.1, 0.07),
      new Vector2(0.07, 0.2), new Vector2(0.12, 0.28), new Vector2(0.12, 0.31), new Vector2(0, 0.31)
    ], 64), new MeshStandardMaterial({ color: 0xece6da, roughness: 0.7 }));
    holder.castShadow = holder.receiveShadow = true;
    g.translate(0, 0.3, 0);
    const c = addCandle(new Mesh(g, wax(H + 0.36)), 0.95, -0.25, H + 0.36);
    c.grp.add(contact(0.36));
    c.grp.add(holder);
  }

  function ribs(g, n, depth, H) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const fade = Math.min(1, Math.max(0, (H - y) * 10));
      const r = 1 - depth * (1 - Math.abs(Math.cos(a * n / 2))) * fade;
      p.setXYZ(i, x * r, y, z * r);
    }
    g.computeVertexNormals();
  }

  // Flame shader
  function makeFlame(size) {
    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending,
      blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uLean: { value: 0 }, uSeed: { value: Math.random() * 10 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        varying vec2 vUv; uniform float uTime,uOn,uLean,uSeed;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){
          float t=uTime+uSeed;
          vec2 p=vec2(vUv.x*2.-1.,vUv.y);
          float y=clamp((p.y-0.16)/0.74,0.,1.);
          float wob=(n(vec2(y*3.,t*4.))-.5)*0.12+(n(vec2(y*7.,t*9.))-.5)*0.04;
          p.x+= (wob+sin(t*2.3)*0.02)*y*1.4 + uLean*y*y;
          float stretch=1.+0.08*sin(t*5.1)+0.05*(n(vec2(t*3.,1.))-.5);
          float yy=clamp(y/stretch,0.,1.);
          float w=0.34*pow(yy,0.42)*pow(1.-yy,1.25);
          float d=abs(p.x)/max(w,0.001);
          float body=smoothstep(1.,0.55,d)*smoothstep(0.,0.05,y)*step(y,stretch*0.999);
          float core=smoothstep(0.7,0.05,d)*smoothstep(0.62,0.12,yy)*smoothstep(0.02,0.12,yy);
          float dark=smoothstep(0.45,0.,d)*smoothstep(0.2,0.04,yy)*smoothstep(0.,0.05,yy);
          float blue=smoothstep(1.,0.5,d)*smoothstep(0.22,0.02,yy);
          vec3 outer=mix(vec3(1.,0.38,0.06),vec3(1.,0.62,0.22),yy);
          vec3 col=mix(outer*1.3,vec3(2.6,2.2,1.5),core);
          col=mix(col,vec3(0.25,0.35,1.1),blue*0.55);
          col=mix(col,vec3(0.9,0.35,0.1),dark*0.6);
          float a=clamp(body*(0.55+core*0.45)+blue*0.15,0.,1.)*uOn;
          vec2 q=vec2(vUv.x*2.-1.,(vUv.y-0.4)*1.5);
          float halo=exp(-dot(q,q)*4.5)*0.16*uOn;
          gl_FragColor=vec4(col*a+vec3(1.,0.55,0.2)*halo, a);
        }`
    });
    const m = new Mesh(new PlaneGeometry(0.42 * size, 0.6 * size), mat);
    m.renderOrder = 10;
    return m;
  }

  // Particles (smoke + embers)
  function particles(n, color, blending) {
    const g = new BufferGeometry();
    const pos = new Float32Array(n * 3), alpha = new Float32Array(n), size = new Float32Array(n);
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aAlpha', new BufferAttribute(alpha, 1));
    g.setAttribute('aSize', new BufferAttribute(size, 1));
    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending,
      uniforms: { uColor: { value: new Color(color) }, uPR: { value: renderer.getPixelRatio() } },
      vertexShader: `attribute float aAlpha,aSize; varying float vA; uniform float uPR;
        void main(){ vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=aSize*uPR*(20./-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; uniform vec3 uColor;
        void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,0.,d)*vA; if(a<0.01) discard; gl_FragColor=vec4(uColor,a); }`
    });
    const pts = new Points(g, mat);
    pts.frustumCulled = false;
    world.add(pts);
    const list = Array.from({ length: n }, () => ({ life: 0, max: 1, v: new Vector3(), p: new Vector3(), s: 1 }));
    let next = 0;
    return {
      emit(at, vel, life, s) {
        const q = list[next]; next = (next + 1) % n;
        q.p.copy(at); q.v.copy(vel); q.life = q.max = life; q.s = s;
      },
      step(dt, drift) {
        for (let i = 0; i < n; i++) {
          const q = list[i];
          if (q.life > 0) {
            q.life -= dt;
            q.p.addScaledVector(q.v, dt);
            q.p.x += Math.sin((q.life + i) * 3) * drift * dt;
          }
          const k = Math.max(0, q.life / q.max);
          pos[i * 3] = q.p.x; pos[i * 3 + 1] = q.p.y; pos[i * 3 + 2] = q.p.z;
          alpha[i] = k * (1 - k) * 4 * 0.55;
          size[i] = q.s * (0.6 + (1 - k) * 0.9);
        }
        g.attributes.position.needsUpdate = g.attributes.aAlpha.needsUpdate = g.attributes.aSize.needsUpdate = true;
      }
    };
  }
  const smoke = particles(90, 0xb3ada1, NormalBlending);
  const embers = particles(140, 0xffa75a, AdditiveBlending);

  // The match
  const match = new Group();
  {
    const stick = new Mesh(new BoxGeometry(0.035, 0.55, 0.035), new MeshStandardMaterial({ color: 0xd9b98a, roughness: 0.9 }));
    stick.position.y = -0.3;
    const head = new Mesh(new SphereGeometry(0.035, 16, 12), new MeshStandardMaterial({ color: 0x5a2a1c, roughness: 0.8 }));
    head.scale.y = 1.4;
    match.add(stick, head);
    const f = makeFlame(0.55);
    f.position.y = 0.1;
    f.material.uniforms.uOn.value = 1;
    match.add(f);
    match.userData.flame = f;
    match.rotation.z = -0.35;
    match.visible = false;
    world.add(match);
  }


  // Layout
  // Fit the candle set into the free area of the layout, at any screen size
  const stackQ = matchMedia('(max-width: 759px), (max-aspect-ratio: 1/1)');
  const center = new Vector3(0.12, 1.02, 0.1);
  const dir = new Vector3(0, 0.24, 1).normalize();
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = 30;
    const top = $('.top').getBoundingClientRect(), copy = $('.copy').getBoundingClientRect();
    const foot = $('.foot').getBoundingClientRect(), game = $('.game').getBoundingClientRect();
    let r;
    if (stackQ.matches) {
      r = { x0: w * 0.02, x1: w * 0.98, y0: copy.bottom + 6, y1: Math.min(game.top, foot.top) - 4 };
    } else {
      r = { x0: copy.right + w * 0.02, x1: w - Math.max(8, w * 0.02), y0: top.bottom + 4, y1: foot.top - 4 };
    }
    const rw = Math.max(80, r.x1 - r.x0), rh = Math.max(80, r.y1 - r.y0);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const D = Math.max((2.55 * h) / (2 * tan * rh), (3.55 * h) / (2 * tan * rw));
    camera.position.copy(center).addScaledVector(dir, D);
    camera.lookAt(center);
    camera.setViewOffset(w, h, w / 2 - (r.x0 + r.x1) / 2, h / 2 - (r.y0 + r.y1) / 2, w, h);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  stackQ.addEventListener?.('change', resize);
  document.fonts?.ready.then(resize);
  resize();

  // Pointer & game logic
  const ptr = { x: -9999, y: -9999, inside: false, speed: 0, lx: 0, ly: 0, lt: 0, down: false };
  const ray = new Raycaster();
  const ndc = new Vector2();
  const tmp = new Vector3();
  let lit = 0, done = false, lastMsg = '';

  function say(t) { if (t !== lastMsg) { hint.textContent = t; lastMsg = t; } }
  function updateUI() {
    lit = candles.filter((c) => c.target).length;
    count.textContent = `${lit} / 3`;
    count.setAttribute('aria-label', `${lit} mum yandı, toplam 3`);
    btn.textContent = lit === 3 ? 'Mumları söndür' : 'Bir mum yak';
    const was = done;
    done = lit === 3;
    document.documentElement.classList.toggle('night', done);
    if (done && !was) {
      say('Işığımız yandı. Çok yakında kapılarımızı açıyoruz.');
      for (let i = 0; i < 60; i++) burst();
    }
  }
  function ignite(c) {
    if (c.target) return;
    c.target = 1;
    updateUI();
    if (!done) say(lit === 1 ? 'Güzel! İki mum kaldı.' : 'Bir mum daha, son!');
  }
  function snuff(c, why) {
    if (!c.target) return;
    c.target = 0;
    for (let i = 0; i < 18; i++) {
      smoke.emit(c.tip.clone().add(new Vector3((Math.random() - 0.5) * 0.05, 0, 0)), new Vector3((Math.random() - 0.5) * 0.12, 0.35 + Math.random() * 0.3, 0), 1.6 + Math.random(), 10 + Math.random() * 10);
    }
    updateUI();
    say(why);
  }
  function burst() {
    const c = candles[(Math.random() * 3) | 0];
    embers.emit(c.tip.clone(), new Vector3((Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3), 2 + Math.random() * 2, 1.2 + Math.random() * 1.6);
  }

  function setPtr(e) {
    const now = performance.now();
    const dx = e.clientX - ptr.lx, dy = e.clientY - ptr.ly, dt = Math.max(8, now - ptr.lt);
    const sp = Math.hypot(dx, dy) / dt;
    ptr.speed = ptr.lt ? ptr.speed * 0.6 + sp * 0.4 : 0;
    ptr.lx = ptr.x = e.clientX; ptr.ly = ptr.y = e.clientY; ptr.lt = now;
    ptr.inside = true;
  }
  const scr = new Vector3();
  function checkPointer() {
    if (!ptr.inside) return;
    for (const c of candles) {
      scr.copy(c.tip).project(camera);
      const sx = (scr.x + 1) / 2 * innerWidth, sy = (1 - scr.y) / 2 * innerHeight;
      const d = Math.hypot(sx - ptr.x, sy - (ptr.y - 6));
      const reach = coarse ? 60 : 38;
      if (!c.target && d < reach && ptr.speed < 1.4) ignite(c);
      else if (c.target && c.on > 0.9 && d < reach * 1.6 && ptr.speed > 2.6) snuff(c, 'Çok hızlıydın, rüzgârın mumu söndürdü. Yavaşça yeniden dene.');
    }
  }
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' || ptr.down) { setPtr(e); checkPointer(); } });
  canvas.addEventListener('pointerdown', (e) => {
    ptr.down = true; ptr.lt = 0; setPtr(e);
    canvas.setPointerCapture?.(e.pointerId);
    // Tap a candle body to light it directly
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(candles.map((c) => c.mesh))[0];
    if (hit) ignite(hit.object.userData.candle);
  });
  const up = (e) => { ptr.down = false; if (e.pointerType === 'touch') ptr.inside = false; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') ptr.inside = false; });

  btn.addEventListener('click', () => {
    if (lit === 3) { candles.forEach((c) => snuff(c, 'Söndü. İstersen yeniden yak.')); return; }
    ignite(candles.find((c) => !c.target));
  });
  say(coarse ? 'Kibriti parmağınla fitile sürükle ya da mumlara dokun.' : 'Kibriti fitile yavaşça yaklaştır. Üç mumu da yak.');
  updateUI();

  // Loop
  const bgDay = new Color(BG_DAY), bgNight = new Color(0x1c1f1a);
  let night = 0, last = performance.now(), t = 0, camX = 0, camY = 0;
  const baseCam = new Vector3();
  function frame(now) {
    const raw = Math.min(0.5, (now - last) / 1000); const dt = Math.min(0.05, raw); last = now; t += dt;
    ptr.speed *= Math.pow(0.02, dt);

    // Match follows pointer on a plane through the scene
    if (ptr.inside) {
      ndc.set((ptr.x / innerWidth) * 2 - 1, -(ptr.y / innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const n = tmp.set(0, 0, 1);
      const denom = ray.ray.direction.dot(n);
      const dist = (0.85 - ray.ray.origin.dot(n)) / denom;
      match.visible = true;
      match.position.copy(ray.ray.origin).addScaledVector(ray.ray.direction, dist);
      match.position.y -= 0.08;
      match.rotation.z = -0.35 + Math.max(-0.4, Math.min(0.4, (ptr.x - ptr.lx) * 0.01));
    } else match.visible = false;

    for (const c of candles) { c.flame.getWorldPosition(c.tip); c.tip.y -= 0.12; }
    checkPointer();

    // Candles: ignite / flicker
    let lightSum = 0;
    for (const c of candles) {
      c.on += (c.target - c.on) * Math.min(1, dt * (c.target ? 3 : 7));
      const u = c.flame.material.uniforms;
      u.uTime.value = reduce ? 0 : t;
      u.uOn.value = c.on;
      const lean = ptr.inside ? Math.max(-0.25, Math.min(0.25, (c.tip.x - match.position.x) * -0.15 * ptr.speed)) : 0;
      u.uLean.value += (lean - u.uLean.value) * dt * 4;
      c.flame.scale.setScalar(0.4 + c.on * 0.6);
      c.flame.quaternion.copy(camera.quaternion);
      const fl = reduce ? 1 : 0.85 + 0.15 * Math.sin(t * 11 + c.glow) * Math.sin(t * 7.3 + c.glow * 2);
      c.light.intensity = c.on * (0.9 + night * 0.7) * fl;
      c.mesh.material.userData.glow.value = c.on * (0.35 + night * 0.45) * fl;
      c.ember.material.opacity = c.on;
      c.ember.material.color.setRGB(3 * fl, 1.1 * fl, 0.3);
      lightSum += c.on;
    }
    const mf = match.userData.flame;
    mf.material.uniforms.uTime.value = reduce ? 0 : t * 1.3;
    mf.quaternion.copy(camera.quaternion);

    // Day to night
    night += ((done ? 1 : 0) - night) * Math.min(1, raw * 1.2);
    hemi.intensity = 0.9 - night * 0.84;
    scene.environmentIntensity = 0.55 - night * 0.5;
    sun.intensity = 2.2 - night * 2.12;
    scene.background.copy(bgDay).lerp(bgNight, night);
    floor.material.opacity = 0.12 + night * 0.25;
    if (done && !reduce && Math.random() < dt * 18) burst();

    smoke.step(dt, 0.15);
    embers.step(dt, 0.4);

    // Gentle camera drift
    if (!reduce) {
      const tx = ptr.inside ? (ptr.x / innerWidth - 0.5) * 0.5 : Math.sin(t * 0.25) * 0.15;
      const ty = ptr.inside ? (ptr.y / innerHeight - 0.5) * 0.25 : 0;
      camX += (tx - camX) * dt * 1.5; camY += (ty - camY) * dt * 1.5;
      world.rotation.y = camX * 0.35;
      world.position.y = -camY * 0.15;
    }
    for (const c of candles) { c.halo.material.opacity = c.on * (0.35 + night * 0.65); c.halo.quaternion.copy(camera.quaternion); }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  document.documentElement.classList.add('ready');
  requestAnimationFrame(frame);
}
