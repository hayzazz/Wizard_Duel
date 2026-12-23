// A small WebGL sprite batcher: premultiplied alpha, additive blending, tint, white flash
// and the player-two recolour, all per sprite.

const VS = `
attribute vec2 p; attribute vec2 uv; attribute vec4 tint; attribute vec3 fx;
uniform vec2 res;
varying vec2 vUv; varying vec4 vTint; varying vec3 vFx;
void main(){ vUv=uv; vTint=tint; vFx=fx; gl_Position=vec4(p.x/res.x*2.0-1.0, 1.0-p.y/res.y*2.0, 0.0, 1.0); }`;

const FS = `
precision mediump float;
uniform sampler2D tex;
varying vec2 vUv; varying vec4 vTint; varying vec3 vFx;
vec3 rgb2hsv(vec3 c){
  vec4 K=vec4(0.0,-1.0/3.0,2.0/3.0,-1.0);
  vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
  vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));
  float d=q.x-min(q.w,q.y);
  return vec3(abs(q.z+(q.w-q.y)/(6.0*d+1.0e-4)), d/(q.x+1.0e-4), q.x);
}
vec3 hsv2rgb(vec3 c){
  vec3 p=abs(fract(c.xxx+vec3(1.0,2.0/3.0,1.0/3.0))*6.0-3.0);
  return c.z*mix(vec3(1.0),clamp(p-1.0,0.0,1.0),c.y);
}
void main(){
  vec4 c=texture2D(tex,vUv);
  if(vFx.y>0.5 && c.a>0.004){            // player two: blue cloth becomes red
    vec3 col=c.rgb/c.a;
    vec3 h=rgb2hsv(col);
    float band=clamp((h.x-0.47)/0.03,0.0,1.0)*clamp((0.76-h.x)/0.03,0.0,1.0)*clamp((h.y-0.30)/0.15,0.0,1.0);
    vec3 n=hsv2rgb(vec3(fract(0.99-(h.x-0.625)*1.2),h.y,h.z));
    c.rgb=mix(col,n,band)*c.a;
  }
  c.rgb=mix(c.rgb,vec3(c.a),vFx.z);
  c.rgb*=vTint.rgb;
  c*=vTint.a;
  c.a*=1.0-vFx.x;                          // additive share
  gl_FragColor=c;
}`;

const FLOATS = 11;       // x y u v r g b a add recolour flash
const MAX = 1500;        // sprites per batch

export class GL {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error('This browser has WebGL turned off.');
    this.gl = gl;
    this.data = new Float32Array(MAX * 4 * FLOATS);
    this.n = 0;
    this.tex = null;
    this.init();
  }

  init() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    this.res = gl.getUniformLocation(prog, 'res');

    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const attr = (name, size, off) => {
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, FLOATS * 4, off * 4);
    };
    attr('p', 2, 0); attr('uv', 2, 2); attr('tint', 4, 4); attr('fx', 3, 8);

    const idx = new Uint16Array(MAX * 6);
    for (let i = 0; i < MAX; i++) idx.set([0, 1, 2, 2, 1, 3].map(v => v + i * 4), i * 6);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  // scale < 1 uploads a smaller copy (texture coordinates are fractions, so nothing else changes)
  texture(image, scale = 1) {
    const gl = this.gl;
    let src = image;
    if (scale !== 1) {
      src = document.createElement('canvas');
      src.width = Math.max(1, Math.round(image.width * scale));
      src.height = Math.max(1, Math.round(image.height * scale));
      src.getContext('2d').drawImage(image, 0, 0, src.width, src.height);
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (src !== image) src.width = src.height = 0;
    this.tex = null;
    return { t, w: image.width, h: image.height };
  }

  begin() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.res, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // source rectangle in image pixels, destination in canvas pixels
  quad(tex, sx, sy, sw, sh, x, y, w, h, r, g, b, a, add, recolor, flash) {
    if (tex !== this.tex || this.n >= MAX) { this.flush(); this.tex = tex; }
    const d = this.data;
    let o = this.n * 4 * FLOATS;
    const u0 = sx / tex.w, v0 = sy / tex.h, u1 = (sx + sw) / tex.w, v1 = (sy + sh) / tex.h;
    for (let k = 0; k < 4; k++) {
      const right = k & 1, bottom = k >> 1;
      d[o++] = right ? x + w : x; d[o++] = bottom ? y + h : y;
      d[o++] = right ? u1 : u0; d[o++] = bottom ? v1 : v0;
      d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
      d[o++] = add; d[o++] = recolor; d[o++] = flash;
    }
    this.n++;
  }

  flush() {
    if (!this.n) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex.t);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.n * 4 * FLOATS));
    gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0);
    this.n = 0;
  }
}
