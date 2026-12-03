// Horizontal sections of the four snow-covered skirts, measured in the source artwork.
// Radius is the distance from the centre line in source pixels, including the needle tips.
const sections = [
  [29, 3], [68, 10], [120, 15], [159, 34], [207, 96], [260, 159],
  [297, 185], [322, 191], [351, 142], [375, 170], [426, 208], [464, 260],
  [505, 285], [543, 289], [572, 231], [603, 225], [660, 265], [709, 345],
  [754, 402], [793, 417], [838, 376], [875, 332], [937, 383],
  [1006, 461], [1068, 532], [1110, 561], [1160, 561], [1206, 545],
  [1252, 497], [1319, 435], [1336, 340],
];
const imageWidth = 1122, imageHeight = 1402;
const sides = 64;
const unit = .286;
const verticalUnit = .265;
const topY = 66;
const toWorldY = row => topY + (row - sections[0][0]) * verticalUnit;

export function firRadius(y) {
  const row = (y - topY) / verticalUnit + sections[0][0];
  const index = sections.findIndex(([v]) => v >= row);
  if (index < 0) return 4;
  if (!index) return sections[0][1] * unit;
  const [a, ra] = sections[index - 1], [b, rb] = sections[index];
  return unit * (ra + (rb - ra) * (row - a) / (b - a));
}

export function garlandLights() {
  // Positions of individual bulbs in the photographed garlands.
  const bulbs = [[609,379],[648,395],[696,408],[476,634],[411,653],[576,971],[632,949],[721,920],[805,881],[356,990],[449,1128],[535,1190],[700,1175],[842,1113]];
  return bulbs.flatMap(([column, row], i) => {
    const y = toWorldY(row), x = (column - imageWidth / 2) * unit;
    const depth = .85 * Math.sqrt(Math.max(0, firRadius(y) ** 2 - x ** 2));
    return [-1, 1].map(sign => ({ x, y, z: sign * depth, phase: i * 1.78 }));
  });
}

export function firMesh() {
  const points = [], triangles = [];
  for (const [row, r] of sections) {
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * Math.PI * 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      // Narrower at each tier's waist. The overlapping snowy rims remain rounded in profile.
      const radius = r * unit * (1 + .018 * Math.sin(5 * angle + row * .013));
      points.push({
        x: c * radius, y: toWorldY(row), z: s * radius * .85,
        u: .5 + c * r / imageWidth, sideU: .5 + s * r * .87 / imageWidth,
        v: row / imageHeight, seam: Math.abs(c),
      });
    }
  }
  for (let ring = 1; ring < sections.length; ring++) {
    for (let i = 0; i < sides; i++) {
      const a = (ring - 1) * (sides + 1) + i, b = a + sides + 1;
      triangles.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return { points, indices: new Uint16Array(triangles) };
}

const vertex = `
  attribute vec4 position;
  attribute vec4 material;
  varying vec4 uv;
  void main() { uv = material; gl_Position = position; }`;
const fragment = `
  precision mediump float;
  uniform sampler2D fir;
  uniform vec2 acrossHall;
  varying vec4 uv;
  void main() {
    vec4 front = texture2D(fir, uv.xy);
    vec4 side = texture2D(fir, vec2(uv.z, uv.y));
    // Blend the side material before a grazing projection can stretch the last needles.
    vec4 color = mix(front, side, smoothstep(.74, .955, uv.w));
    if (color.a < .12) discard;
    // Keep the candle and moon directions fixed in the cloister as the crown turns.
    vec2 radial = vec2(uv.x - .5, (uv.z - .5) / .87);
    float facing = dot(radial / max(length(radial), .001), acrossHall);
    float candle = smoothstep(.05, .95, -facing) * (.48 + .52 * uv.y);
    float moon = smoothstep(.12, 1., facing) * (1. - .38 * uv.y);
    color.rgb *= vec3(.90, .94, .97) + candle * vec3(.15, .045, -.045)
      + moon * vec3(-.035, .025, .10);
    gl_FragColor = color;
  }`;

export class SnowFir {
  constructor(width, height, onReady) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.mesh = firMesh();
    this.image = new Image();
    this.image.onload = () => {
      this.gl = this.canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
      if (this.gl) this.prepare();
      this.ready = true;
      onReady();
    };
    this.image.src = new URL('./media/snow-fir.webp', import.meta.url).href;
  }

  prepare() {
    const gl = this.gl;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { this.gl = null; return; }
    gl.useProgram(program);
    this.acrossHall = gl.getUniformLocation(program, 'acrossHall');
    const points = this.mesh.points;
    this.positions = new Float32Array(points.length * 4);
    const attribute = (name, data, usage) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      const index = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, 4, gl.FLOAT, false, 0, 0);
      return buffer;
    };
    attribute('material', new Float32Array(points.flatMap(p => [p.u, p.v, p.sideU, p.seam])), gl.STATIC_DRAW);
    this.positionBuffer = attribute('position', this.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.mesh.indices, gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.DEPTH_TEST);
  }

  draw(ctx, project, width, height) {
    if (!this.ready) return;
    const gl = this.gl;
    if (!gl || gl.isContextLost()) {
      this.drawSoftware(ctx, project);
      return;
    }
    let i = 0;
    for (const p of this.mesh.points) {
      const { x, y, depth, scale } = project(p), w = 1 / scale;
      this.positions[i++] = (2 * x / width - 1) * w;
      this.positions[i++] = (1 - 2 * y / height) * w;
      this.positions[i++] = -depth / 750 * w;
      this.positions[i++] = w;
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const origin = project({ x: 0, y: 257, z: 0 });
    const east = project({ x: 1, y: 257, z: 0 });
    const south = project({ x: 0, y: 257, z: 1 });
    gl.uniform2f(this.acrossHall, (east.x - origin.x) / east.scale, (south.x - origin.x) / south.scale);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.positions);
    gl.drawElements(gl.TRIANGLES, this.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    ctx.drawImage(this.canvas, 0, 0, width, height);
  }

  // Canvas-only devices project the same mesh, painting its visible faces back to front.
  drawSoftware(ctx, project) {
    const points = this.mesh.points.map(p => ({ ...p, ...project(p) }));
    const faces = [], indices = this.mesh.indices;
    for (let i = 0; i < indices.length; i += 3) {
      const a = points[indices[i]], b = points[indices[i + 1]], c = points[indices[i + 2]];
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >= 0) continue;
      faces.push({ a, b, c, depth: a.depth + b.depth + c.depth });
    }
    faces.sort((a, b) => a.depth - b.depth);
    for (const { a, b, c } of faces) {
      const u = a.seam + b.seam + c.seam > 2.55 ? 'sideU' : 'u';
      const ux = (b[u] - a[u]) * imageWidth, vx = (c[u] - a[u]) * imageWidth;
      const uy = (b.v - a.v) * imageHeight, vy = (c.v - a.v) * imageHeight;
      const determinant = ux * vy - vx * uy;
      if (Math.abs(determinant) < .001) continue;
      const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - a.x, ey = c.y - a.y;
      const m = (dx * vy - ex * uy) / determinant, n = (dy * vy - ey * uy) / determinant;
      const o = (ex * ux - dx * vx) / determinant, p = (ey * ux - dy * vx) / determinant;
      const sx = a[u] * imageWidth, sy = a.v * imageHeight;
      ctx.save();
      ctx.beginPath();
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
      for (const [i, v] of [a,b,c].entries()) {
        // Subpixel overlap prevents seams between adjacent antialiased triangles.
        const length = Math.hypot(v.x - cx, v.y - cy) || 1;
        const x = v.x + .34 * (v.x - cx) / length, y = v.y + .34 * (v.y - cy) / length;
        if (!i) ctx.moveTo(x,y); else ctx.lineTo(x,y);
      }
      ctx.closePath();
      ctx.clip();
      ctx.transform(m,n,o,p,a.x - m*sx - o*sy,a.y - n*sx - p*sy);
      ctx.drawImage(this.image, 0, 0);
      ctx.restore();
    }
  }
}
