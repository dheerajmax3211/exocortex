'use client';

import dynamic from 'next/dynamic';

// react-force-graph-3d uses window/document/WebGL immediately on import,
// so it MUST be loaded with ssr: false in Next.js
const ForceGraph3D = dynamic(() => import('react-force-graph-3d'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full w-full bg-field">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
        <span className="text-soft text-xs">Opening the map</span>
      </div>
    </div>
  ),
});

export default ForceGraph3D;
