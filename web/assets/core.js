/* O núcleo do Jarvis: uma esfera de luz num shader WebGL (sem bibliotecas).
   Respira sozinha, acompanha o cursor de leve e brilha mais com Nucleo.agitar() (quando o Jarvis responde). */
(function () {
  const canvas = document.getElementById('nucleo');
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true });
  const api = { agitar() {}, acalmar() {}, mirar() {}, pulso() {} };
  window.Nucleo = api;
  if (!gl) { canvas.classList.add('sem-webgl'); return; }

  const vert = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const frag = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uBoost; uniform vec2 uMouse; uniform float uPulse;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
void main(){
  vec2 uv = (gl_FragCoord.xy - .5*uRes) / uRes.y;
  float t = uTime;
  float breath = .5 + .5*sin(t*1.25);
  float R = .262 * (1. + .012*breath + .018*uBoost + .02*uPulse);
  float r = length(uv);
  vec3 ciano = vec3(.50, .86, 1.);
  vec3 fundo = vec3(.03, .22, .48);
  vec3 col = vec3(0.); float a = 0.;
  if (r < R) {
    vec2 p = uv / R;
    float z = sqrt(max(0., 1. - dot(p, p)));
    vec3 n = normalize(vec3(p, z));
    // coordenadas na superfície, girando devagar (mais rápido quando agitado)
    vec2 q = p / (1. + z*.9);
    q += uMouse * .25;
    q = rot(t*(.08 + .12*uBoost)) * q;
    vec2 w = q * 2.6;
    float f1 = fbm(w + vec2(t*.12, -t*.07));
    float f2 = fbm(rot(.6)*w*1.3 + f1*1.8 + vec2(-t*.09, t*.11));
    float sw = fbm(w*1.6 + f2*2.4);
    float fil = pow(1. - abs(2.*sw - 1.), 7.);              // filamentos finos e claros
    float fil2 = pow(1. - abs(2.*f2 - 1.), 14.);
    float fres = pow(1. - z, 2.2);                           // borda acesa
    float centro = pow(max(0., 1. - length(p - vec2(.06, .08))*1.25), 4.);
    vec3 base = mix(vec3(.015, .11, .27), vec3(.08, .38, .70), f1*f1*1.4);
    col = base*(.55 + .45*z)
        + vec3(.35, .78, 1.)*pow(fil, 1.6)*(.55 + .5*uBoost + .2*breath)
        + vec3(.7, .92, 1.)*fil2*.35
        + vec3(.45, .82, 1.)*pow(1. - z, 2.8)*(1.1 + .4*uBoost)
        + vec3(.8, .96, 1.)*pow(centro, 1.6)*(.75 + .5*uBoost + .3*uPulse);
    // luz especular no alto à esquerda
    col += vec3(.9, .98, 1.) * pow(max(dot(n, normalize(vec3(-.45, .55, .7))), 0.), 22.) * .3;
    a = smoothstep(R, R - .005, r);
  }
  float d = max(r - R, 0.);
  float halo = (exp(-d*13.)*.55 + exp(-d*42.)*.6) * (.62 + .28*breath + .45*uBoost + .5*uPulse);
  vec3 h = vec3(.32, .74, 1.) * halo;
  vec3 outc = col*a + h*(1. - a);
  float alpha = clamp(max(a, halo*.95), 0., 1.);
  gl_FragColor = vec4(outc, alpha);
}`;

  function shader(tipo, src) {
    const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, vert));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['uRes', 'uTime', 'uBoost', 'uMouse', 'uPulse'].forEach((n) => (U[n] = gl.getUniformLocation(prog, n)));
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let boost = 0, alvoBoost = 0, pulso = 0;
  const mouse = [0, 0], alvoMouse = [0, 0];
  api.agitar = () => { alvoBoost = 1; };
  api.acalmar = () => { alvoBoost = 0; };
  api.mirar = (x, y) => { alvoMouse[0] = x; alvoMouse[1] = y; };
  api.pulso = () => { pulso = 1; };

  function tamanho() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(64, Math.round(r.width * dpr)), h = Math.max(64, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  }
  window.addEventListener('resize', tamanho);

  const t0 = performance.now();
  function quadro(agora) {
    tamanho();
    boost += (alvoBoost - boost) * 0.05;
    pulso *= 0.94;
    mouse[0] += (alvoMouse[0] - mouse[0]) * 0.06;
    mouse[1] += (alvoMouse[1] - mouse[1]) * 0.06;
    canvas.style.transform = `translate(${mouse[0] * 7}px, ${-mouse[1] * 7}px)`;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, (agora - t0) / 1000);
    gl.uniform1f(U.uBoost, boost);
    gl.uniform1f(U.uPulse, pulso);
    gl.uniform2f(U.uMouse, mouse[0], mouse[1]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    requestAnimationFrame(quadro);
  }
  requestAnimationFrame(quadro);
})();
