'use client';
import type { Snapshot } from '@/lib/types';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, CanvasTexture, SRGBColorSpace, type Mesh } from 'three';

// A 40 ft reefer, roughly to scale (12.0 x 2.3 x 2.5 m inside), scaled down.
const L = 6,
  Wd = 1.15,
  Hh = 1.25;
const NODE_POS: Record<string, [number, number, number]> = {
  A: [-L / 2 + 0.5, Hh * 0.75, 0], // evaporator end, return air
  B: [0, Hh * 0.55, Wd * 0.25], // middle of the load
  C: [L / 2 - 0.5, Hh * 0.35, -Wd * 0.2], // door end, warmest spot
};

function colorFor(t: number | undefined, limit: number) {
  if (t === undefined) return '#475569';
  const x = Math.max(0, Math.min(1, (t - (limit - 6)) / 10)); // -24 → blue, -14 → red
  const r = Math.round(56 + x * (248 - 56)),
    g = Math.round(189 - x * (189 - 113)),
    b = Math.round(248 - x * (248 - 113));
  return `rgb(${r},${g},${b})`;
}

// Text label drawn on a canvas texture. Drei's <Html> mounts a separate React root per label,
// and React 19 warns when that root unmounts mid-render, so labels stay inside the three.js scene.
function Label({ text, alert }: { text: string; alert: boolean }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => {
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 30px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const w = Math.min(canvas.width - 4, ctx.measureText(text).width + 28);
    const x = (canvas.width - w) / 2;
    ctx.fillStyle = alert ? 'rgba(239,68,68,0.85)' : 'rgba(15,23,42,0.85)';
    ctx.beginPath();
    ctx.roundRect(x, 8, w, 48, 10);
    ctx.fill();
    ctx.fillStyle = alert ? '#ffffff' : '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, 33);
    texture.needsUpdate = true;
  }, [texture, text, alert]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <sprite position={[0, 0.34, 0]} scale={[1, 0.25, 1]}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}

function Node({
  id,
  t,
  outvoted,
  silent,
  limit,
}: {
  id: string;
  t?: number;
  outvoted: boolean;
  silent: boolean;
  limit: number;
}) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current)
      ref.current.scale.setScalar(
        silent ? 1 : 1 + Math.sin(clock.elapsedTime * 3 + id.charCodeAt(0)) * 0.08
      );
  });
  const c = silent ? '#334155' : colorFor(t, limit);
  return (
    <group position={NODE_POS[id]}>
      <mesh ref={ref}>
        <sphereGeometry args={[0.12, 32, 32]} />
        <meshStandardMaterial color={c} emissive={c} emissiveIntensity={silent ? 0 : 1.6} />
      </mesh>
      {/* Keep the light mounted (intensity 0 when silent): adding or removing a light recompiles every shader. */}
      <pointLight color={c} intensity={silent ? 0 : 1.2} distance={1.6} />
      <Label
        text={`${id} ${silent ? 'silent' : t !== undefined ? `${t.toFixed(1)}°` : '–'}${outvoted ? ' ✗' : ''}`}
        alert={outvoted || silent}
      />
    </group>
  );
}

// The reefer unit's own sensors sit at the front wall: supply air leaves along the floor, return air comes back
// at the top. They are a second witness (they don't vote), so they are drawn as squares, not like the nodes.
const REEFER_POS = {
  supply: [-L / 2 + 0.06, 0.15, Wd * 0.38] as [number, number, number],
  return: [-L / 2 + 0.06, Hh - 0.15, -Wd * 0.38] as [number, number, number],
};

function ReeferSensor({
  kind,
  t,
  alarm,
  limit,
}: {
  kind: 'supply' | 'return';
  t: number | null;
  alarm: boolean;
  limit: number;
}) {
  const c = t == null ? '#475569' : colorFor(t, limit);
  return (
    <group position={REEFER_POS[kind]}>
      <mesh>
        <boxGeometry args={[0.06, 0.16, 0.16]} />
        <meshStandardMaterial color={c} emissive={c} emissiveIntensity={t == null ? 0 : 1.2} />
      </mesh>
      <Label
        text={`${kind === 'supply' ? 'Supply' : 'Return'} ${t != null ? `${t.toFixed(1)}°` : '–'}${alarm ? ' !' : ''}`}
        alert={alarm}
      />
    </group>
  );
}

function Cartons() {
  const items: [number, number, number][] = [];
  for (let x = -L / 2 + 0.9; x < L / 2 - 0.5; x += 0.55)
    for (let z of [-0.28, 0.28]) for (let y = 0.17; y < Hh * 0.7; y += 0.33) items.push([x, y, z]);
  return (
    <>
      {items.map((p, i) => (
        <mesh key={i} position={p}>
          <boxGeometry args={[0.48, 0.3, 0.5]} />
          <meshStandardMaterial color="#c8b48a" roughness={0.9} transparent opacity={0.55} />
        </mesh>
      ))}
    </>
  );
}

function Reefer({ doorOpen }: { doorOpen: boolean }) {
  return (
    <group>
      <RoundedBox args={[L, Hh, Wd]} radius={0.04} position={[0, Hh / 2, 0]}>
        <meshPhysicalMaterial
          color="#cfe8ff"
          transparent
          opacity={0.08}
          roughness={0.2}
          metalness={0.1}
        />
      </RoundedBox>
      <lineSegments position={[0, Hh / 2, 0]}>
        <edgesGeometry args={[new BoxGeometry(L, Hh, Wd)]} />
        <lineBasicMaterial color="#7dd3fc" transparent opacity={0.6} />
      </lineSegments>
      {/* Reefer machinery at the front wall */}
      <mesh position={[-L / 2 - 0.12, Hh / 2, 0]}>
        <boxGeometry args={[0.22, Hh * 0.95, Wd * 0.95]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.4} />
      </mesh>
      {/* Doors swing open on a door event */}
      <group position={[L / 2, Hh / 2, Wd / 2]} rotation={[0, doorOpen ? 1.6 : 0, 0]}>
        <mesh position={[0, 0, -Wd / 4]}>
          <boxGeometry args={[0.03, Hh * 0.98, Wd / 2]} />
          <meshStandardMaterial
            color={doorOpen ? '#fbbf24' : '#94a3b8'}
            transparent
            opacity={0.7}
          />
        </mesh>
      </group>
      <group position={[L / 2, Hh / 2, -Wd / 2]} rotation={[0, doorOpen ? -1.6 : 0, 0]}>
        <mesh position={[0, 0, Wd / 4]}>
          <boxGeometry args={[0.03, Hh * 0.98, Wd / 2]} />
          <meshStandardMaterial
            color={doorOpen ? '#fbbf24' : '#94a3b8'}
            transparent
            opacity={0.7}
          />
        </mesh>
      </group>
      <Cartons />
    </group>
  );
}

// Pull the camera back on narrow (portrait phone) screens so the whole 40 ft box stays in view.
function FitCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const k = size.width / size.height < 1.3 ? 1.55 : 1;
    camera.position.set(3.6 * k, 2.2 * k, 3.9 * k);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

export default function Container3D({ snap }: { snap: Snapshot }) {
  const latest = snap.trusted.at(-1);
  const lastDoor = snap.readings.filter((r) => r.node === 'A').at(-1)?.door === 1;
  // The reefer unit's telematics feed, when one is connected (a logger file has no position in the box).
  const unit = (snap.reefer ?? []).find((r) => !r.source.startsWith('logger:'));
  return (
    <div className="h-[300px] md:h-[340px] w-full rounded-lg overflow-hidden bg-gradient-to-b from-[#0a1626] to-[#050b14]">
      <Canvas camera={{ position: [3.6, 2.2, 3.9], fov: 42 }} dpr={[1, 2]}>
        <FitCamera />
        <ambientLight intensity={0.5} />
        <directionalLight position={[5, 8, 5]} intensity={1.1} />
        <gridHelper args={[14, 28, '#1c2f4a', '#10203a']} />
        <Reefer doorOpen={lastDoor} />
        {unit && (
          <>
            <ReeferSensor
              kind="supply"
              t={unit.supply_c}
              alarm={unit.alarms.length > 0}
              limit={snap.limitC}
            />
            <ReeferSensor
              kind="return"
              t={unit.return_c}
              alarm={unit.alarms.length > 0}
              limit={snap.limitC}
            />
          </>
        )}
        {['A', 'B', 'C'].map((n) => {
          const p = snap.perNode.find((x) => x.node === n);
          const silent = !p || (!!latest && p.seq < latest.seq - 1);
          return (
            <Node
              key={n}
              id={n}
              t={p?.t_air}
              limit={snap.limitC}
              silent={silent}
              outvoted={!!latest?.outliers.includes(n)}
            />
          );
        })}
        <OrbitControls
          autoRotate
          autoRotateSpeed={0.6}
          enablePan={false}
          minDistance={3}
          maxDistance={12}
          target={[0, 0.5, 0]}
        />
      </Canvas>
    </div>
  );
}
