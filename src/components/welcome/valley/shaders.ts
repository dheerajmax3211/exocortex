/** Colours are worked in sRGB and written straight to the screen, as paint would be mixed. */

const LIGHT = /* glsl */ `
uniform vec3 uSunDir, uSun, uAmbient, uShadow, uFog, uZenith, uMiddle, uHorizon, uCloud;
uniform float uFogDensity, uNight, uTime, uMorph;
vec3 paintLight(vec3 c, vec3 n, float r) {
  vec3 key = normalize(uSunDir * vec3(1., 1., .15) + vec3(0., .55, .5));
  float d = dot(n, key) * .5 + .5;
  d = d * d;
  vec3 lit = c * (uAmbient * .72 + uSun * d * .95);
  lit = mix(lit, c * uShadow * 1.9, (1. - d) * .5);
  return lit * (.86 + r * .28);
}
vec3 skyColor(vec3 d, float cloud) {
  float e = abs(d.y);
  vec3 c = mix(uHorizon, uMiddle, smoothstep(0., .2, e));
  c = mix(c, uZenith, smoothstep(.12, .62, e));
  c = mix(c, uCloud, cloud * .62 * smoothstep(.0, .12, e));
  float s = acos(clamp(dot(d, normalize(uSunDir)), -1., 1.));
  float rings = .5 + .5 * sin(s * 62. - uTime * .25);
  c = mix(c, uSun, exp(-s * 5.5) * (.5 + rings * .42));
  return c;
}
float fogAmount(float dist) { return 1. - exp(-pow(dist * uFogDensity, 1.5) * 1.6); }
`

const PRESENCE = /* glsl */ `
uniform float uPresence[5];
/* 1 when a stroke is in place, 0 when it is gone. Far things go first and the house goes last. */
float presence(vec3 p, float r, float group) {
  float v = uPresence[int(group + .5)];
  float order = clamp(length(p.xz) / 150., 0., 1.) * .55 + r * .45;
  return clamp(v * 1.7 - order * .7, 0., 1.);
}
`

export const strokeVertex = /* glsl */ `
precision highp float;
attribute vec3 iPos, iNormal, iColor, iBrain, iBrainNormal;
attribute vec4 iRand;
attribute vec2 iSize;
uniform vec3 uPointer, uMist, uBrainCenter;
uniform float uPointerPower, uPointerRadius, uBrainScale, uIntro, uPulse, uBrainStroke;
uniform mat3 uBrainTurn;
varying vec2 vUv;
varying vec3 vColor;
varying float vSeed;
${LIGHT}
${PRESENCE}
void main() {
  float r1 = iRand.x, r2 = iRand.y, group = iRand.w;
  float here = presence(iPos, r1, group);
  float gone = 1. - here;
  vec3 p = iPos;

  float loose = group == 1. ? .09 : group == 0. ? .05 : .0;
  float gust = sin(uTime * 1.1 + p.x * .22 + p.z * .16) + .5 * sin(uTime * 2.3 + p.x * .6 + r1 * 6.);
  p.x += gust * loose * clamp((p.y + 1.) * .25, .3, 1.6);
  if (group == 4.) p.x += sin(uTime * .5 + r1 * 40.) * .5;

  float blow = gone * gone;
  p += vec3(1., .42, .25) * blow * (7. + 26. * r2);
  p.y += sin(blow * 5. + r1 * 9.) * blow * 3.;
  p.z += cos(blow * 6. + r2 * 12.) * blow * 4.;

  /* First arrival: the picture is painted in from the house outwards. */
  float reach = clamp(uIntro * 1.6 - (length(iPos.xz) / 170. * .75 + r1 * .3), 0., .35) / .35;
  float size = smoothstep(0., .5, here) * reach;

  float m = clamp(uMorph * 1.7 - r1 * .45 - clamp(length(iPos.xz) / 160., 0., 1.) * .25, 0., 1.);
  m = m * m * (3. - 2. * m);
  vec3 bn = normalize(iBrainNormal);
  float fold = length(iBrainNormal);
  vec3 brainLocal = iBrain * (1. + uPulse * .05 * sin(uTime * 9. - iBrain.y * 9.) + .006 * sin(uTime * 1.2));
  vec3 b = uBrainCenter + uBrainTurn * brainLocal * uBrainScale;
  float arc = sin(m * 3.14159);
  vec3 flight = mix(p, b, m);
  float turn = arc * (1.1 + r2 * .8);
  vec2 q = flight.xz - uBrainCenter.xz;
  flight.xz = uBrainCenter.xz + mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * q * (1. - arc * .25);
  flight.y += arc * (3. + r2 * 9.);
  p = flight;

  vec3 away = p - uPointer;
  float push = exp(-dot(away, away) / (uPointerRadius * uPointerRadius)) * uPointerPower;
  p += normalize(away + vec3(0., .6 * uPointerRadius, .001)) * push * uPointerRadius * (.5 + r2 * .55);

  vec3 n = normalize(mix(iNormal, uBrainTurn * bn, m));
  vec3 c = paintLight(iColor, n, r2);
  vec3 mist = uMist * (.93 + r2 * .1);
  c = mix(c, mist, gone * .75);

  /* Windows and lamps burn at night. */
  float lamp = step(.98, iColor.r) * step(.74, iColor.g) * step(iColor.g, .79) * step(iColor.b, .32) * step(1.5, group) * step(group, 2.5);
  c = mix(c, vec3(1., .78, .36) * (.92 + .1 * r2), lamp * (1. - gone) * max(uNight, .25) * (1. - m));
  /* House light spills onto the verandah. */
  float spill = exp(-dot(iPos - vec3(.3, 3.4, 4.), iPos - vec3(.3, 3.4, 4.)) / 13.);
  c += iColor * vec3(1., .62, .3) * spill * uNight * .95 * (1. - m) * (1. - gone);

  if (m > 0.) {
    float t = iBrain.z * .42 + iBrain.y * .3 + .48 + (r2 - .5) * .2;
    vec3 region = mix(vec3(.20, .36, .94), vec3(.10, .74, .76), smoothstep(.05, .3, t));
    region = mix(region, vec3(1., .76, .26), smoothstep(.3, .54, t));
    region = mix(region, vec3(1., .40, .36), smoothstep(.56, .78, t));
    region = mix(region, vec3(.94, .34, .70), smoothstep(.8, .98, t));
    vec3 bc = mix(region, iColor, .22);
    vec3 view = normalize(cameraPosition - p);
    float facing = max(dot(n, view), 0.);
    float key = max(dot(n, normalize(vec3(-.55, .7, .6))), 0.);
    bc *= (.26 + key * .95) * fold * (.82 + r1 * .36);
    bc += vec3(.42, .5, 1.) * pow(1. - facing, 3.) * .5 * fold;
    bc += vec3(1., .85, .5) * uPulse * exp(-abs(fract(iBrain.y * .5 + .5 - uTime * .35) - .5) * 14.) * .9;
    c = mix(c, bc, m);
  }

  vec4 mv = viewMatrix * vec4(p, 1.);
  c = mix(c, uFog, fogAmount(-mv.z) * (1. - m));
  vec2 s = mix(iSize, vec2(uBrainStroke * (.75 + r2 * .6), uBrainStroke * .42), m) * size * (1. - arc * .4);
  /* Loose paint passing right by the eye would hide the view. */
  s *= mix(1., smoothstep(3., 26., -mv.z), clamp(max(gone * 1.6, arc * 1.3), 0., 1.));
  float angle = iRand.z + gust * loose * .8 + blow * 5. * (r1 - .5) + push * 2. + arc * (r1 - .5) * 6.;
  angle = mix(angle, (r1 - .5) * 1.6 + iBrain.y * 1.5, m);
  mv.xy += mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * (position.xy * s);
  vUv = position.xy * 2.;
  vColor = c;
  vSeed = r1 * 40. + r2 * 7.;
  gl_Position = size < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
}
`

/** A brush mark: uneven bristles run along it, and it frays where the brush lifts off. */
export const strokeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vSeed;
float h1(float n) { return fract(sin(n * 12.9898 + floor(vSeed * 9.) * 1.37) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }
void main() {
  float bend = vUv.y + (vUv.x * vUv.x - .5) * .16 * (h1(3.) - .5) * 4.;
  float hairs = n1(bend * 4.5 + 20.) * .6 + n1(bend * 11. + 60.) * .4;
  float end = .74 + .26 * hairs;
  float x = abs(vUv.x) / (vUv.x > 0. ? end : .5 + end * .5);
  float edge = pow(x, 3.) + pow(abs(bend), 3.);
  if (edge > 1.) discard;
  float load = .5 - vUv.x * .5;
  vec3 c = vColor * (.93 + hairs * (.09 + .07 * (1. - load))) + (vUv.y * .5 + .5) * .03;
  gl_FragColor = vec4(c, 1.);
}
`

export const solidVertex = /* glsl */ `
precision highp float;
attribute vec3 iColor;
attribute float iGroup;
uniform vec3 uMist;
uniform float uIntro;
varying vec3 vColor;
varying float vKeep;
${LIGHT}
${PRESENCE}
void main() {
  float ground = step(iGroup, .5);
  float here = presence(position, .35, iGroup);
  vec3 c = paintLight(iColor, normalize(normal), .3) * .9;
  float spill = exp(-dot(position - vec3(.3, 3.4, 4.), position - vec3(.3, 3.4, 4.)) / 13.);
  c += iColor * vec3(1., .62, .3) * spill * uNight * .8;
  c = mix(c, uMist, (1. - here) * .95);
  vec4 mv = viewMatrix * vec4(position, 1.);
  vColor = mix(c, uFog, fogAmount(-mv.z));
  float reach = clamp(uIntro * 1.6 - (length(position.xz) / 170. * .75 + .15), 0., .35) / .35;
  float keep = ground > .5 ? 1. : smoothstep(.25, .7, here);
  vKeep = keep * reach * (1. - smoothstep(.02, .32, uMorph));
  gl_Position = projectionMatrix * mv;
}
`

export const solidFragment = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vKeep;
void main() {
  float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy / 3.), vec2(.06711056, .00583715))));
  if (vKeep < .995 && grain >= vKeep) discard;
  gl_FragColor = vec4(vColor, 1.);
}
`

export const skyBackVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.);
  gl_Position = p.xyww;
}
`
export const skyBackFragment = /* glsl */ `
precision highp float;
varying vec3 vDir;
${LIGHT}
void main() {
  vec3 d = normalize(vDir);
  float s = acos(clamp(dot(d, normalize(uSunDir)), -1., 1.));
  vec3 disc = mix(uSun, vec3(1., .985, .92), .72);
  gl_FragColor = vec4(mix(skyColor(d, .25), disc, 1. - smoothstep(.05, .056, s)), 1.);
}
`

/** Sky strokes follow the horizon, and curl into rings around the sun or moon. */
export const skyStrokeVertex = /* glsl */ `
precision highp float;
attribute vec3 iDir, iRand;
varying vec2 vUv;
varying vec3 vColor;
varying float vSeed;
uniform float uSkyIn;
${LIGHT}
void main() {
  float r1 = iRand.x, r2 = iRand.y;
  float drift = uTime * .004;
  vec3 d = vec3(iDir.x * cos(drift) - iDir.z * sin(drift), iDir.y, iDir.x * sin(drift) + iDir.z * cos(drift));
  vec3 sun = normalize(uSunDir);
  float s = acos(clamp(dot(d, sun), -1., 1.));
  vec3 c = skyColor(normalize(d + (vec3(r1, r2, fract(r1 * 7.)) - .5) * .11), iRand.z);
  c *= .95 + r2 * .1;
  float isStar = step(.955, r1) * step(.3, uNight);
  float star = isStar * uNight * smoothstep(.06, .3, d.y);
  c = mix(c, vec3(1., .93, .68), smoothstep(0., .7, star) * (.8 + .2 * sin(uTime * 1.6 + r2 * 60.)));

  mat3 v = mat3(viewMatrix);
  vec3 vd = v * d;
  vec3 tangent = v * cross(d, sun);
  float wave = sin(d.x * 5. + d.y * 9.) * .35 + sin(d.z * 7. + 1.) * .25;
  float curl = atan(tangent.y, tangent.x);
  vec2 level = vec2(cos(wave), sin(wave));
  vec2 ring = vec2(cos(curl), sin(curl));
  if (dot(level, ring) < 0.) ring = -ring;
  vec2 along = normalize(mix(level, ring, exp(-s * 2.6)));
  vec2 size = mix(vec2(.115, .026) * (.7 + r2 * .7), vec2(.0085), isStar);
  size *= mix(1., .55, exp(-s * 6.)) * uSkyIn * step(.057, s);
  vec2 o = position.xy * size;
  vd.xy += along * o.x + vec2(-along.y, along.x) * o.y;
  vUv = position.xy * 2.;
  vColor = c;
  vSeed = r1 * 40.;
  vec4 p = projectionMatrix * vec4(vd, 1.);
  gl_Position = vd.z > -.05 ? vec4(2., 2., 2., 1.) : vec4(p.xy, p.w * .9999, p.w);
}
`

/** Lights: memories, the threads between them, and fireflies. */
export const glowVertex = /* glsl */ `
precision highp float;
attribute vec3 iPos, iBrain, iColor;
attribute vec4 iInfo; /* size, order, kind, memory */
uniform float uLights, uLinks, uNight, uTime, uMorph, uHot, uBrainScale, uCalm;
uniform vec3 uBrainCenter;
uniform mat3 uBrainTurn;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float order = iInfo.y, kind = iInfo.z;
  float on = kind < .5 ? smoothstep(order * .7, order * .7 + .3, uLights)
    : kind < 1.5 ? step(order, uLinks * 1.02) * smoothstep(0., .1, uLinks)
    : uNight * (1. - smoothstep(0., .25, uMorph)) * (.35 + .65 * pow(.5 + .5 * sin(uTime * 1.3 + order * 90.), 3.));
  vec3 p = iPos;
  if (kind > 1.5) p += vec3(sin(uTime * .31 + order * 50.), sin(uTime * .47 + order * 70.) * .5, cos(uTime * .27 + order * 30.)) * 1.8;
  vec3 b = uBrainCenter + uBrainTurn * iBrain * uBrainScale;
  p = mix(p, b, smoothstep(0., 1., clamp(uMorph * 1.5 - order * .5, 0., 1.)));
  float hot = kind < .5 ? 1. - min(abs(iInfo.w - uHot), 1.) : 0.;
  float run = kind > .5 && kind < 1.5 ? .55 + 1.1 * pow(.5 + .5 * sin(order * 14. - uTime * 2.2), 6.) : 1.;
  float size = iInfo.x * (1. + hot * (.7 + .12 * sin(uTime * 3.))) * (.92 + .08 * sin(uTime * 2. + order * 40.));
  size *= mix(1., .62, uMorph);
  vec4 mv = viewMatrix * vec4(p, 1.);
  /* Close to the camera a light would fill the screen, so it is held back. */
  size *= smoothstep(4., 34., -mv.z) * .86 + .14;
  mv.xyz += normalize(-mv.xyz) * .5;
  mv.xy += position.xy * size;
  vUv = position.xy * 2.;
  vColor = iColor * on * run * uCalm;
  gl_Position = on < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
}
`
export const glowFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float d = length(vUv);
  if (d > 1.) discard;
  float core = smoothstep(.2, .06, d);
  float halo = pow(1. - d, 2.6);
  float rings = .75 + .25 * sin(d * 26.);
  gl_FragColor = vec4(vColor * halo * rings * .8 + (vColor * .5 + .5) * core * step(.02, vColor.r), 1.);
}
`

/** Mist lying in the valley, and steam off the coffee. */
export const hazeVertex = /* glsl */ `
precision highp float;
attribute vec3 iPos;
attribute vec4 iInfo; /* width, height, kind, random */
uniform float uTime, uSteam, uMorph, uHaze;
varying vec2 vUv;
varying float vAlpha, vSeed;
void main() {
  vec3 p = iPos;
  vec2 size = iInfo.xy;
  float alpha;
  if (iInfo.z > .5) {
    float life = fract(uTime * .16 + iInfo.w);
    p.y += life * 1.25;
    p.x += sin(life * 5. + iInfo.w * 9.) * .12;
    size *= .35 + life * 1.1;
    alpha = sin(life * 3.14159) * .55 * uSteam;
  } else {
    p.x += sin(uTime * .05 + iInfo.w * 20.) * 7.;
    alpha = uHaze * (1. - smoothstep(0., .3, uMorph));
  }
  vec4 mv = viewMatrix * vec4(p, 1.);
  alpha *= iInfo.z > .5 ? 1. : smoothstep(12., 40., -mv.z);
  mv.xy += position.xy * size;
  vUv = position.xy * 2.;
  vAlpha = alpha;
  vSeed = iInfo.w * 30.;
  gl_Position = alpha < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
}
`
export const hazeFragment = /* glsl */ `
precision highp float;
uniform vec3 uHazeColor;
varying vec2 vUv;
varying float vAlpha, vSeed;
void main() {
  float d = length(vUv);
  float streak = .7 + .3 * sin(vUv.y * 16. + sin(vUv.x * 4. + vSeed) * 1.6 + vSeed);
  gl_FragColor = vec4(uHazeColor, smoothstep(1., .1, d) * streak * vAlpha);
}
`

export const rainVertex = /* glsl */ `
precision highp float;
attribute vec4 iInfo;
uniform float uTime, uRain;
varying float vA;
varying float vX;
void main() {
  vec3 box = vec3(34., 22., 30.);
  vec3 base = iInfo.xyz * box;
  base.y -= uTime * (24. + iInfo.w * 10.);
  base.x += base.y * .1;
  vec3 local = mod(base - cameraPosition, box) - box * .5;
  vec4 mv = viewMatrix * vec4(cameraPosition + local, 1.);
  mv.xy += vec2(position.x * .022 + position.y * .1, position.y * 1.15);
  vA = uRain * step(iInfo.w, uRain) * smoothstep(1.5, 5., -mv.z);
  vX = position.y;
  gl_Position = vA < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
}
`
export const rainFragment = /* glsl */ `
precision highp float;
varying float vA;
varying float vX;
void main() { gl_FragColor = vec4(.95, 1., .98, vA * .55 * (.5 + vX)); }
`
