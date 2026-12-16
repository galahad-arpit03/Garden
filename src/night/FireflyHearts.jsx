import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { rng, heightAt } from '../world/terrain'
import { tod, reel, DUR, CODE } from './tod'
import { camPose } from './Reel'

const GHOSTS = 5                   // trail copies: each firefly leaves a short light streak while it flies (TouchDesigner feedback look)
const MAX_TEXT = 9500, HEART_PTS = 64
// small hearts around the words: [right, up, depth (m from the camera), size (m), order]
const HEARTS = [[-1.25, 2.9, 6.6, 0.3, 0], [0.55, 3.55, 7.4, 0.32, 1], [-1.55, 0.55, 6.2, 0.24, 2], [1.5, 0.75, 6.6, 0.26, 3],
  [0.15, 3.9, 8.2, 0.24, 4], [-0.6, 0.0, 5.6, 0.19, 5], [0.9, 0.1, 5.9, 0.2, 6], [-2.0, 1.9, 7.8, 0.22, 7]]

/** at night the fireflies gather: small glowing hearts float up, then the words are written in the air (one line per '\n') */
export default function FireflyHearts({ text = 'For You\nSree' }) {
  const { points, geo } = useMemo(() => {
    const N = (MAX_TEXT + HEARTS.length * HEART_PTS) * GHOSTS
    const g = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['aCenter', 3], ['aOff', 3], ['aS', 4], ['aTime', 3]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(N * size), size))
    g.setDrawRange(0, 0)
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uNight: tod.uNight, uPx: { value: Math.min(window.devicePixelRatio, 2) }, uR: { value: new THREE.Vector3() } },
      vertexShader: /* glsl */ `
        uniform float uT, uNight, uPx; uniform vec3 uR;
        attribute vec3 aCenter, aOff, aTime; attribute vec4 aS;   // aS: seeds xyz, w = 0 words / 1 heart ;  aTime: gather start, rise start, ghost index
        varying float vA; varying float vHeart;
        vec3 at(float t){
          vec3 s = aS.xyz;
          vec3 wander = position + vec3(sin(t * (0.3 + s.x * 0.4) + s.y * 40.0) * 0.6, sin(t * (0.5 + s.z * 0.5) + s.x * 20.0) * 0.25, cos(t * (0.35 + s.y * 0.3) + s.z * 30.0) * 0.6);
          float g = smoothstep(0.0, 1.0, (t - aTime.x) / (1.5 + s.y * 0.6));
          float pulse = 1.0 + 0.07 * sin(t * 3.4 + aS.w * aTime.y) * aS.w;
          vec3 tgt = aCenter + aOff * pulse + vec3(0.0, 1.0, 0.0) * max(0.0, t - aTime.y) * 0.16 * aS.w
                   + vec3(sin(t * 2.1 + s.x * 50.0), sin(t * 1.7 + s.y * 50.0), 0.0) * 0.008;
          // the flight curls through the air on the way to its place
          float a = s.z * 6.2832 + g * 4.0;
          vec3 curl = (uR * cos(a) + vec3(0.0, 1.0, 0.0) * sin(a)) * sin(g * 3.1416) * (0.5 + s.x * 0.6);
          return mix(wander, tgt, g) + curl;
        }
        void main(){
          float k = aTime.z;                               // 0 = the firefly itself, 1.. = its trail
          float t = uT - k * 0.035;
          vec4 mv = viewMatrix * vec4(at(t), 1.0);
          float g = smoothstep(0.0, 1.0, (uT - aTime.x) / 1.6);
          float flying = sin(g * 3.1416);
          float blink = mix(pow(max(0.0, sin(uT * (1.3 + aS.x * 1.5) + aS.z * 60.0)), 3.0), 0.82 + 0.18 * sin(uT * 4.0 + aS.x * 30.0), g);
          float wake = smoothstep(0.3 + aS.y * 0.4, 0.55 + aS.y * 0.4, uNight);
          vA = wake * (0.12 + 0.88 * blink) * (k < 0.5 ? 1.0 : flying * pow(1.0 - k / ${GHOSTS}.0, 2.0) * 0.7) * smoothstep(0.6, 2.0, -mv.z);
          vHeart = aS.w;
          gl_PointSize = min((k < 0.5 ? 3.4 + aS.w * 0.8 : 2.4) * uPx * 7.0 / -mv.z * (1.0 + 0.4 * (1.0 - g)), 12.0 * uPx);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA, vHeart;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.5, 0.0, d); core *= core;
          vec3 col = mix(vec3(1.0, 0.84, 0.48), vec3(1.0, 0.52, 0.66), vHeart);
          gl_FragColor = vec4(col * core * vA * 9.0, 1.0);
        }`,
    })
    const o = new THREE.Points(g, m)
    o.frustumCulled = false
    return { points: o, geo: g }
  }, [])

  useEffect(() => {
    let dead = false
    ;(async () => {
      await document.fonts.load('220px "Great Vibes"')
      if (dead) return
      // where the camera ends up: the words hang in the sky in front of it
      const E = new THREE.Vector3(), L = new THREE.Vector3()
      const F = camPose(DUR, E, L)
      const R = new THREE.Vector3(-F.z, 0, F.x), U = new THREE.Vector3(0, 1, 0)
      points.material.uniforms.uR.value.copy(R)
      const C = E.clone().addScaledVector(F, 7).addScaledVector(U, (CODE ? 1.5 : 1.75) + (text.split('\n').length - 1) * 0.3)
      // sample the words from a canvas
      const lines = text.split('\n'), LH = 225, CX = 900
      const cv = document.createElement('canvas'); cv.width = 1800; cv.height = 420 + (lines.length - 1) * LH
      const cx = cv.getContext('2d')
      cx.font = '220px "Great Vibes"'; cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'; cx.fillStyle = '#fff'
      lines.forEach((l, i) => cx.fillText(l, CX, 280 + i * LH))
      const ws = lines.map((l) => cx.measureText(l).width)
      const scale = 2.9 / Math.max(...ws), CY = 215 + (lines.length - 1) * LH / 2     // widest line is 2.9 m; the block is centred
      const img = cx.getImageData(0, 0, cv.width, cv.height).data
      const Rn = rng(2024), pts = []
      for (let y = 0; y < cv.height; y += 3) for (let x = 0; x < cv.width; x += 3) if (img[(y * cv.width + x) * 4 + 3] > 140) pts.push([x + (Rn() - 0.5) * 1.8, y + (Rn() - 0.5) * 1.8])
      while (pts.length > MAX_TEXT) pts.splice(Math.floor(Rn() * pts.length), 1)
      // each line is written left to right, one after the other, all within 14.9 s .. 16.5 s (so the last ones land before 20 s)
      const total = ws.reduce((a, b) => a + b, 0), WRITE = 1.6, starts = []
      ws.reduce((t, wl) => (starts.push(t), t + (wl / total) * WRITE), 14.9)
      const items = []     // [center, offset, kind, gatherStart, riseStart]
      for (const [x, y] of pts) {
        const li = Math.min(lines.length - 1, Math.max(0, Math.round((y - 215) / LH))), wl = ws[li]
        const off = new THREE.Vector3().addScaledVector(R, (x - CX) * scale).addScaledVector(U, -(y - CY) * scale)
        items.push([C, off, 0, starts[li] + Math.min(1, Math.max(0, (x - CX + wl / 2) / wl)) * (wl / total) * WRITE + Rn() * 0.35, 99])
      }
      for (const [r, u, d, sz, ord] of HEARTS) {
        const hc = E.clone().addScaledVector(F, d).addScaledVector(R, r).addScaledVector(U, CODE ? u * 0.78 : u)
        const t0 = 13.2 + ord * 0.38
        for (let i = 0; i < HEART_PTS; i++) {
          const a = (i / HEART_PTS) * Math.PI * 2
          const hx = 16 * Math.sin(a) ** 3, hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
          const off = new THREE.Vector3().addScaledVector(R, (hx / 17) * sz).addScaledVector(U, (hy / 17) * sz)
          items.push([hc, off, 1, t0 + Rn() * 0.5, t0 + 2.2])
        }
      }
      const A = (n) => geo.attributes[n].array
      const P = A('position'), Cn = A('aCenter'), O = A('aOff'), S = A('aS'), T = A('aTime')
      let v = 0
      for (const [c, off, kind, gs, rs] of items) {
        const sx = Rn(), sy = Rn(), sz = Rn()
        // each firefly starts low among the flowers somewhere around the spot it will fly to
        const st = E.clone().addScaledVector(F, 2.5 + Rn() * 10).addScaledVector(R, (Rn() - 0.5) * 11)
        st.y = heightAt(st.x, st.z) + 0.2 + Math.pow(Rn(), 1.6) * 1.8
        for (let k = 0; k < GHOSTS; k++, v++) {
          P.set([st.x, st.y, st.z], v * 3); Cn.set([c.x, c.y, c.z], v * 3); O.set([off.x, off.y, off.z], v * 3)
          S.set([sx, sy, sz, kind], v * 4); T.set([gs, rs, k], v * 3)
        }
      }
      for (const n of ['position', 'aCenter', 'aOff', 'aS', 'aTime']) geo.attributes[n].needsUpdate = true
      geo.setDrawRange(0, v)
      window.__heartsReady = true
    })()
    return () => { dead = true }
  }, [geo, points, text])

  useFrame(() => { points.material.uniforms.uT.value = reel.t })
  return <primitive object={points} />
}
