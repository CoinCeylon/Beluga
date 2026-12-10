'use client';
import type { Snapshot } from '@/lib/types';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/**
 * Dynamic QR, like a QR data logger's screen: it changes with every reading.
 * Scanning it opens a page that checks that exact signed reading.
 */
export function LiveQR({ snap }: { snap: Snapshot }) {
  const [svg, setSvg] = useState('');
  const [url, setUrl] = useState('');
  const latest = [...snap.perNode].sort((a, b) => b.seq - a.seq || a.node.localeCompare(b.node))[0];

  useEffect(() => {
    if (!latest) return;
    const u = `${location.origin}/verify?c=${snap.container}&n=${latest.node}&s=${latest.seq}&h=${latest.hash.slice(0, 16)}`;
    setUrl(u);
    QRCode.toString(u, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#050b14', light: '#e6f1ff' },
    }).then(setSvg);
  }, [latest?.seq, latest?.node, latest?.hash, snap.container]);

  return (
    <div className="flex items-center gap-4">
      <div
        className="w-32 h-32 shrink-0 rounded-lg overflow-hidden bg-[#e6f1ff]"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="text-xs text-slate-400 space-y-1 min-w-0">
        <p className="text-sm text-slate-200">Scan the pallet</p>
        <p>
          This code changes with every signed reading. Anyone at a port can scan it with a phone
          camera and check the reading, with no app.
        </p>
        {latest && (
          <p className="num text-slate-500 truncate">
            #{latest.seq} node {latest.node} · {latest.hash.slice(0, 16)}…
          </p>
        )}
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="text-ice underline">
            open check page
          </a>
        )}
      </div>
    </div>
  );
}
