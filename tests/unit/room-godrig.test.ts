import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bindGod, blinkAt, moveGod, noise1 } from '../../src/room/godrig.ts';

/** A tiny God: Body > Torso > Chest > Neck > Head (> Jaw), each joint a plain node, as the model exports them. */
function tinyGod(): { scene: THREE.Scene; j: Record<string, THREE.Object3D> } {
  const scene = new THREE.Scene();
  const god = new THREE.Group();
  god.name = 'God';
  scene.add(god);
  const j: Record<string, THREE.Object3D> = {};
  let parent: THREE.Object3D = god;
  for (const [name, y] of [['Body', 0.5], ['Torso', 0.1], ['Chest', 0.2], ['Neck', 0.25], ['Head', 0.1], ['Jaw', -0.05]] as const) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(0, y, 0);
    parent.add(o);
    j[name] = o;
    parent = o;
  }
  j['Jaw']!.userData['bind'] = [0.1, 0, 0];
  return { scene, j };
}

const angleBetween = (a: THREE.Quaternion, b: THREE.Quaternion): number => a.angleTo(b);

describe('God rig', () => {
  it('noise is smooth and stays in 0..1', () => {
    let prev = noise1(0, 3);
    for (let x = 0; x < 50; x += 0.01) {
      const n = noise1(x, 3);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      expect(Math.abs(n - prev)).toBeLessThan(0.05);
      prev = n;
    }
  });

  it('blinks every few seconds, each blink quick', () => {
    let blinks = 0;
    let closedFor = 0;
    let longest = 0;
    let was = 0;
    for (let t = 0; t < 120; t += 0.005) {
      const b = blinkAt(t);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
      if (b > 0 && was === 0) blinks++;
      closedFor = b > 0 ? closedFor + 0.005 : 0;
      longest = Math.max(longest, closedFor);
      was = b;
    }
    expect(blinks).toBeGreaterThan(120 / 6.5);
    expect(blinks).toBeLessThan(120 / 2.4);
    expect(longest).toBeLessThan(0.25);
  });

  it('finds no God where there is none', () => {
    expect(bindGod(new THREE.Scene())).toBeNull();
  });

  it('shares the director’s turn of the torso and head down the spine and neck, and keeps it whole', () => {
    const { scene, j } = tinyGod();
    const r = bindGod(scene)!;
    expect(r).not.toBeNull();
    j['Torso']!.quaternion.setFromEuler(new THREE.Euler(0.3, 0.1, 0));
    j['Head']!.quaternion.setFromEuler(new THREE.Euler(-0.2, 0.4, 0));
    const torsoTurn = j['Torso']!.quaternion.clone();
    const headTurn = j['Head']!.quaternion.clone();
    moveGod(r, { t: 0, live: false, talk: 0, rot: () => undefined });
    const spine = j['Torso']!.quaternion.clone().multiply(j['Chest']!.quaternion);
    const neck = j['Neck']!.quaternion.clone().multiply(j['Head']!.quaternion);
    expect(angleBetween(spine, torsoTurn)).toBeLessThan(1e-6);
    expect(angleBetween(neck, headTurn)).toBeLessThan(1e-6);
    // and both joints take a real part of it
    expect(j['Chest']!.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.05);
    expect(j['Torso']!.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.05);
  });

  it('holds still in a frozen shot, and talks and breathes while the scene plays', () => {
    const { scene, j } = tinyGod();
    const r = bindGod(scene)!;
    const pose = (t: number, live: boolean, talk: number): THREE.Quaternion[] => {
      for (const o of Object.values(j)) o.quaternion.identity();
      moveGod(r, { t, live, talk, rot: () => undefined });
      return ['Chest', 'Head', 'Jaw'].map((n) => j[n]!.quaternion.clone());
    };
    const a = pose(1.0, false, 1);
    const b = pose(2.7, false, 1);
    a.forEach((q, i) => expect(angleBetween(q, b[i]!)).toBeLessThan(1e-9));
    // frozen, the jaw rests at its modelled (bind) turn
    expect(angleBetween(a[2]!, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0, 0)))).toBeLessThan(1e-9);
    // live and talking, the jaw opens (and closes) over a second
    let most = 0;
    for (let t = 3; t < 4; t += 0.02) most = Math.max(most, angleBetween(pose(t, true, 1)[2]!, a[2]!));
    expect(most).toBeGreaterThan(0.05);
    expect(most).toBeLessThan(0.2);
    // live, the chest moves with the breath
    let chest = 0;
    for (let t = 0; t < 5; t += 0.1) chest = Math.max(chest, angleBetween(pose(t, true, 0)[0]!, pose(0, false, 0)[0]!));
    expect(chest).toBeGreaterThan(0.005);
    expect(chest).toBeLessThan(0.08);
  });
});
