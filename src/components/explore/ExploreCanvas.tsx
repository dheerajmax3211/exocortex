'use client';

import React, { useRef, useEffect, useMemo, useCallback, useState } from 'react';
import ForceGraph3D from './ForceGraph3DWrapper';
import NodeCard from './NodeCard';
import { playNodeTone, isAudioEnabled, toggleAudio } from '@/lib/audio/soundscapes';
import type { NeuralLens } from './NeuralLensBar';
import { runSpreadingActivation, type AffectiveProfile } from '@/lib/cognitive-memory';
import { getLocalGraphPayload, isLocalFirstMode } from '@/lib/local-runtime/local-brain-client';

import {
  type BrainLobeId,
  type CameraMode,
  type CameraAngles,
  type EntityCitation,
  type InsideCameraPose,
  type NeuralAtlasBuildResult,
  type NodeFocusRequest,
  BRAIN_LOBES,
  BRAIN_LOBE_LIST,
  DEFAULT_ORBIT_CAMERA,
  DEFAULT_INSIDE_POSE,
  MAX_PITCH,
  buildNeuralAtlasGroup,
  clampInsideBrain,
  clampNodeToBrainLobe,
  clampPointToBrainShell,
  computeAnglesFromDirection,
  computeAnglesFromYawPitch,
  computeForwardVector,
  computeRightVector,
  createSeededRandom,
  isInsideBrainShell,
  mapEntityToBrainLobe,
} from '@/lib/graph/neural-atlas';

// ---- Types ----
export interface Graph3DNode {
  [key: string]: any;
  id: string;
  name: string;
  type: string;
  val: number;
  isUser?: boolean;
  isDomainHub?: boolean;
  isCategory?: boolean;
  lobeId?: BrainLobeId;
  nodeRole?: 'user' | 'hub' | 'category' | 'leaf';
  connectionCount: number;
  fx?: number;
  fy?: number;
  fz?: number;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  isTension?: boolean;
  tensionSeverity?: string;
  tensionHeadline?: string;
  createdAt?: string;
  startDate?: string;
  endDate?: string;
  salience?: number;
  recency?: number;
  strength?: number;
  mentionCount?: number;
  recallCount?: number;
  perspectiveCount?: number;
  affect?: AffectiveProfile;
  isEpisodicDetail?: boolean;
}

export interface Graph3DLink {
  source: string | Graph3DNode;
  target: string | Graph3DNode;
  relation?: string;
  createdAt?: string;
  occurredOn?: string;
  synapticWeight?: number;
  __srcLobe?: BrainLobeId;
  __dstLobe?: BrainLobeId;
  __isCrossLobe?: boolean;
  __isTensionLink?: boolean;
  __hasParticle?: boolean;
  __particleOffset?: number;
  __particleSpeed?: number;
  __particleWidth?: number;
  __synapseColor?: string;
}

interface ExploreCanvasProps {
  onViewProfile?: (entityId: string) => void;
  focusedNodeId?: string | null;
  focusRequest?: NodeFocusRequest | null;
  focusedLobe?: BrainLobeId | null;
  onFocusLobe?: (lobe: BrainLobeId | null) => void;
  graphRefreshToken?: number;
  onGraphLoaded?: (stats: { nodeCount: number; edgeCount: number; nodes?: any[] }) => void;
  activeLens?: NeuralLens;
  temporalThreshold?: number | null;
  highlightedEntityNames?: string[];
  isAutoOrbit?: boolean;
  onToggleAutoOrbit?: () => void;
  onStatsChange?: (stats: {
    minTimestamp: number;
    maxTimestamp: number;
    activeNodesCount: number;
    totalNodesCount: number;
    tensionCount: number;
  }) => void;
  cameraMode?: CameraMode;
  onChangeCameraMode?: (mode: CameraMode) => void;
  onCameraAnglesChange?: (angles: CameraAngles) => void;
  isInputBlocked?: boolean;
}

// ---- WebGL ErrorBoundary ----
interface ErrorBoundaryProps {
  children: React.ReactNode;
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class WebGLErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unable to initialize 3D WebGL Neural Canvas.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#030308] p-6 z-30">
          <div className="max-w-md w-full rounded-2xl bg-black/75 backdrop-blur-2xl border border-rose-500/30 p-6 text-center shadow-[0_20px_60px_rgba(0,0,0,0.7)]">
            <div className="w-11 h-11 mx-auto mb-3 rounded-full bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-300 text-lg">
              !
            </div>
            <h2 className="text-base font-semibold text-white mb-1.5">
              3D WebGL Brain Renderer Interrupted
            </h2>
            <p className="text-xs text-white/60 mb-4 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                this.props.onRetry?.();
              }}
              className="px-4 py-2 rounded-full bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-mono tracking-wider transition-all"
            >
              RETRY RENDERER
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---- Category Colors (2026 Luminescent Gemstone Palette) ----
const CATEGORY_COLORS: Record<string, string> = {
  person: '#f472b6',     // Rose Quartz / Connection
  place: '#34d399',      // Bio-Emerald / Location
  restaurant: '#fbbf24', // Warm Amber / Culinary
  dish: '#fb923c',       // Sunset Coral / Taste
  movie: '#c084fc',      // Luminous Violet / Cinema
  show: '#a855f7',       // Electric Violet / Media
  book: '#38bdf8',       // Cyber Azure / Literature
  event: '#facc15',      // Solar Topaz / Occasion
  period: '#e879f9',     // Orchid Mist / Era
  school: '#2dd4bf',     // Seafoam Teal / Education
  org: '#60a5fa',        // Steel Cobalt / Industry
  item: '#94a3b8',       // Titanium Silver / Artifact
  other: '#64748b',      // Slate / General
};

function matchesLens(node: Graph3DNode, lens?: NeuralLens): boolean {
  if (!lens || lens === 'all') return true;
  if (node.isUser) return true;
  if (lens === 'tensions') return Boolean(node.isTension);
  if (lens === 'energizing') {
    const a = node.affect;
    return Boolean(
      a &&
        (a.valence >= 0.18 ||
          a.emotion === 'joy' ||
          a.emotion === 'pride' ||
          a.emotion === 'awe' ||
          a.emotion === 'calm')
    );
  }
  if (lens === 'flashbulb') {
    const a = node.affect;
    return Boolean(a && (a.isFlashbulb || a.arousal >= 0.55));
  }
  if (lens === 'social') return node.type === 'person' || node.type === 'org' || node.type === 'school';
  if (lens === 'culinary') return node.type === 'restaurant' || node.type === 'dish';
  if (lens === 'hubs') return Boolean(node.isDomainHub || node.isCategory);
  if (lens === 'media') return node.type === 'movie' || node.type === 'show' || node.type === 'book';
  return true;
}

// Geometry cache for performance (shared across all nodes)
const geoCache = new Map<string, any>();

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getLinkHash(link: any, index = 0): number {
  const src = typeof link.source === 'object' ? link.source.id : String(link.source || '');
  const tgt = typeof link.target === 'object' ? link.target.id : String(link.target || '');
  return hashString(`${src}->${tgt}:${index}`);
}

const SPARK_PALETTE = [
  '#00f0ff', // Cyber Cyan
  '#38bdf8', // Sky Azure
  '#818cf8', // Celestial Indigo
  '#c084fc', // Nebula Violet
  '#34d399', // Bio-Emerald
  '#ffffff', // Diamond White
  '#facc15', // Solar Topaz
];

function getNodeRole(node: Graph3DNode): 'user' | 'hub' | 'category' | 'leaf' {
  if (node.isUser) return 'user';
  if (node.isDomainHub || (node as any).props?.is_domain_hub) return 'hub';
  if (node.isCategory || (node as any).props?.is_category) return 'category';
  return 'leaf';
}

function clampSimulationNodes(nodes: Graph3DNode[] | undefined | null) {
  if (!nodes || nodes.length === 0) return;
  for (const node of nodes) {
    const role = node.nodeRole ?? getNodeRole(node);
    const lobeId: BrainLobeId = node.lobeId ?? 'frontal';
    const pos = {
      x: Number.isFinite(node.x) ? (node.x as number) : 0,
      y: Number.isFinite(node.y) ? (node.y as number) : 0,
      z: Number.isFinite(node.z) ? (node.z as number) : 0,
    };
    clampNodeToBrainLobe(pos, lobeId, role);
    if (!isInsideBrainShell(pos, lobeId)) {
      clampPointToBrainShell(pos, lobeId, 0.84);
    }
    node.x = pos.x;
    node.y = pos.y;
    node.z = pos.z;
  }
}

function resolveTargetNode(
  request: NodeFocusRequest | EntityCitation,
  nodes: Graph3DNode[]
): Graph3DNode | undefined {
  if (request.id) {
    const byId = nodes.find(n => n.id === request.id);
    if (byId) return byId;
  }
  const needle = (request.name || request.id || '').trim().toLowerCase();
  if (!needle) return undefined;

  const exact = nodes.find(n => (n.name || '').trim().toLowerCase() === needle);
  if (exact) return exact;

  return nodes.find(n => (n.name || '').trim().toLowerCase().includes(needle));
}

function checkWebGLAvailable(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

export default function ExploreCanvas({
  onViewProfile,
  focusedNodeId,
  focusRequest = null,
  focusedLobe = null,
  onFocusLobe,
  graphRefreshToken = 0,
  onGraphLoaded,
  activeLens = 'all',
  temporalThreshold = null,
  highlightedEntityNames = [],
  isAutoOrbit = true,
  onToggleAutoOrbit,
  onStatsChange,
  cameraMode = 'orbit',
  onChangeCameraMode,
  onCameraAnglesChange,
  isInputBlocked = false,
}: ExploreCanvasProps) {
  const fgRef = useRef<any>(null);
  const graphContainerRef = useRef<HTMLDivElement | null>(null);
  const nebulaGroupRef = useRef<any>(null);
  const atlasRef = useRef<NeuralAtlasBuildResult | null>(null);
  const pulseAnimRef = useRef<number | null>(null);
  const insideRafRef = useRef<number | null>(null);
  const hasInitializedCameraRef = useRef(false);
  const prevCameraModeRef = useRef<CameraMode>(cameraMode);
  const prevFocusedLobeRef = useRef<BrainLobeId | null>(null);
  const lastHandledFocusNonceRef = useRef<number | null>(null);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const isAutoOrbitRef = useRef<boolean>(isAutoOrbit);
  const isInputBlockedRef = useRef<boolean>(isInputBlocked);
  const onChangeCameraModeRef = useRef(onChangeCameraMode);
  const onCameraAnglesChangeRef = useRef(onCameraAnglesChange);
  const onGraphLoadedRef = useRef(onGraphLoaded);
  const lastAnglesRef = useRef<CameraAngles | null>(null);
  const lobeVisualsRef = useRef<Map<BrainLobeId, { pointsMat: any; glowMat: any }>>(new Map());
  const lobeLabelsRef = useRef<Map<BrainLobeId, any>>(new Map());
  const insidePoseRef = useRef<InsideCameraPose>({
    position: { ...DEFAULT_INSIDE_POSE.position },
    yaw: DEFAULT_INSIDE_POSE.yaw,
    pitch: DEFAULT_INSIDE_POSE.pitch,
  });
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const selectedNodeRef = useRef<Graph3DNode | null>(null);
  const hoveredNodeRef = useRef<Graph3DNode | null>(null);
  const focusedLobeRef = useRef<BrainLobeId | null>(focusedLobe);
  const autoRotateSpeedRef = useRef<number>(isAutoOrbit && cameraMode === 'orbit' ? 0.25 : 0);
  const lastSceneFrameTimeRef = useRef<number>(0);

  const [graphData, setGraphData] = useState<{ nodes: Graph3DNode[]; links: Graph3DLink[] }>({
    nodes: [],
    links: [],
  });
  const [selectedNode, setSelectedNode] = useState<Graph3DNode | null>(null);
  const [hoveredNode, setHoveredNode] = useState<Graph3DNode | null>(null);
  const [currentContextId, setCurrentContextId] = useState<string | null>(null);
  const [contextHistory, setContextHistory] = useState<string[]>([]);
  const [cardPos, setCardPos] = useState({ x: 0, y: 0 });
  const [threeLib, setThreeLib] = useState<typeof import('three') | null>(null);
  const [spriteTextLib, setSpriteTextLib] = useState<any>(null);
  const [mounted, setMounted] = useState(false);
  const [webglSupported, setWebglSupported] = useState(true);
  const [canvasRetryKey, setCanvasRetryKey] = useState(0);
  const [isGraphReady, setIsGraphReady] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [showControlsHelp, setShowControlsHelp] = useState(false);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    isAutoOrbitRef.current = isAutoOrbit;
  }, [isAutoOrbit]);

  useEffect(() => {
    isInputBlockedRef.current = isInputBlocked;
    if (isInputBlocked) {
      pressedKeysRef.current.clear();
    }
  }, [isInputBlocked]);

  useEffect(() => {
    onChangeCameraModeRef.current = onChangeCameraMode;
  }, [onChangeCameraMode]);

  useEffect(() => {
    onCameraAnglesChangeRef.current = onCameraAnglesChange;
  }, [onCameraAnglesChange]);

  useEffect(() => {
    onGraphLoadedRef.current = onGraphLoaded;
  }, [onGraphLoaded]);

  useEffect(() => {
    selectedNodeRef.current = selectedNode;
  }, [selectedNode]);

  useEffect(() => {
    hoveredNodeRef.current = hoveredNode;
  }, [hoveredNode]);

  useEffect(() => {
    focusedLobeRef.current = focusedLobe;
  }, [focusedLobe]);

  const emitAngles = useCallback((angles: CameraAngles) => {
    const prev = lastAnglesRef.current;
    if (prev && prev.yawDeg === angles.yawDeg && prev.pitchDeg === angles.pitchDeg) {
      return;
    }
    lastAnglesRef.current = angles;
    onCameraAnglesChangeRef.current?.(angles);
  }, []);

  const applyInsidePose = useCallback(() => {
    const fg = fgRef.current;
    const camera = fg?.camera?.();
    if (!camera) return;

    const pose = insidePoseRef.current;
    pose.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pose.pitch));
    clampInsideBrain(pose.position);

    const fwd = computeForwardVector(pose.yaw, pose.pitch);
    camera.up?.set?.(0, 1, 0);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(
      pose.position.x + fwd.x * 100,
      pose.position.y + fwd.y * 100,
      pose.position.z + fwd.z * 100
    );

    emitAngles(computeAnglesFromYawPitch(pose.yaw, pose.pitch));
  }, [emitAngles]);

  useEffect(() => {
    setAudioMuted(!isAudioEnabled());
  }, []);

  const handleToggleAudio = useCallback(() => {
    const enabled = toggleAudio();
    setAudioMuted(!enabled);
  }, []);

  // Poll until dynamically-loaded ForceGraph3D instance exposes scene(), controls(), and camera()
  useEffect(() => {
    if (!mounted || !webglSupported || !threeLib || !spriteTextLib || isGraphReady) return;
    let cancelled = false;
    let rafId = 0;

    const checkReady = () => {
      if (cancelled) return;
      const fg = fgRef.current;
      if (fg?.scene?.() && fg?.controls?.() && fg?.camera?.()) {
        setIsGraphReady(true);
        return;
      }
      rafId = requestAnimationFrame(checkReady);
    };

    rafId = requestAnimationFrame(checkReady);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [mounted, webglSupported, threeLib, spriteTextLib, isGraphReady, canvasRetryKey]);

  // Update Three.js OrbitControls auto-rotation mode when switching out of orbit
  useEffect(() => {
    if (!isGraphReady || !fgRef.current) return;
    const controls = fgRef.current.controls?.();
    if (controls && cameraMode !== 'orbit') {
      autoRotateSpeedRef.current = 0;
      controls.autoRotateSpeed = 0;
      controls.autoRotate = false;
    }
  }, [isGraphReady, isAutoOrbit, cameraMode]);

  // Fast entity ID lookup map
  const nodeMap = useMemo(() => {
    const map = new Map<string, Graph3DNode>();
    graphData.nodes.forEach(n => map.set(n.id, n));
    return map;
  }, [graphData.nodes]);

  // Helper to extract timestamp from a node
  const getNodeTimestamp = useCallback((node: Graph3DNode | undefined): number | null => {
    if (!node) return null;
    if (node.startDate) {
      const d = new Date(node.startDate).getTime();
      if (!isNaN(d)) return d;
    }
    if (node.createdAt) {
      const d = new Date(node.createdAt).getTime();
      if (!isNaN(d)) return d;
    }
    return null;
  }, []);

  // Helper to check if a node is in the future relative to temporal scrubber
  const isNodeFuture = useCallback(
    (node: Graph3DNode | undefined): boolean => {
      if (!node || node.isUser || temporalThreshold === null || temporalThreshold === undefined) {
        return false;
      }
      const t = getNodeTimestamp(node);
      return t !== null && t > temporalThreshold;
    },
    [getNodeTimestamp, temporalThreshold]
  );

  // Notify parent of min/max timestamps, tension count, and active nodes count
  useEffect(() => {
    if (graphData.nodes.length === 0) return;

    let minTs = Infinity;
    let maxTs = -Infinity;
    let tensionCount = 0;

    graphData.nodes.forEach(n => {
      if (n.isTension) tensionCount++;
      const t = getNodeTimestamp(n);
      if (t !== null && !isNaN(t)) {
        if (t < minTs) minTs = t;
        if (t > maxTs) maxTs = t;
      }
    });

    const now = Date.now();
    if (minTs === Infinity) minTs = now - 365 * 24 * 3600 * 1000 * 3;
    if (maxTs === -Infinity || maxTs < minTs) maxTs = now;
    if (maxTs > now + 86400000) maxTs = now;

    const activeCount =
      temporalThreshold !== null && temporalThreshold !== undefined
        ? graphData.nodes.filter(n => !isNodeFuture(n)).length
        : graphData.nodes.length;

    onStatsChange?.({
      minTimestamp: minTs,
      maxTimestamp: maxTs,
      activeNodesCount: activeCount,
      totalNodesCount: graphData.nodes.length,
      tensionCount,
    });
  }, [graphData.nodes, temporalThreshold, getNodeTimestamp, isNodeFuture, onStatsChange]);

  // Active focus target for neural spotlight highlighting
  const activeFocusNode = hoveredNode || selectedNode;

  // Live 2-hop Spreading Activation cascade around active focus node (Collins & Loftus)
  const connectedState = useMemo(() => {
    const empty = {
      nodeIds: new Set<string>(),
      hop1NodeIds: new Set<string>(),
      hop2NodeIds: new Set<string>(),
      linkIds: new Set<any>(),
      hop2LinkIds: new Set<any>(),
    };
    if (!activeFocusNode) return empty;

    const weightedEdges = graphData.links.map((l: any) => ({
      src: typeof l.source === 'object' ? l.source.id : String(l.source),
      dst: typeof l.target === 'object' ? l.target.id : String(l.target),
      weight: typeof l.synapticWeight === 'number' ? l.synapticWeight : 0.75,
    }));

    const spread = runSpreadingActivation([activeFocusNode.id], weightedEdges, 2, 0.58);
    const nodeIds = new Set<string>([activeFocusNode.id]);
    const hop1NodeIds = new Set<string>();
    const hop2NodeIds = new Set<string>();
    const linkIds = new Set<any>();
    const hop2LinkIds = new Set<any>();

    let hop2Added = 0;
    for (const item of spread.activated) {
      if (item.hop === 1) {
        hop1NodeIds.add(item.id);
        nodeIds.add(item.id);
      } else if (item.hop === 2 && item.score >= 0.12 && hop2Added < 14) {
        hop2NodeIds.add(item.id);
        nodeIds.add(item.id);
        hop2Added++;
      }
    }

    graphData.links.forEach((l: any) => {
      const srcId = typeof l.source === 'object' ? l.source.id : String(l.source);
      const tgtId = typeof l.target === 'object' ? l.target.id : String(l.target);
      if (srcId === activeFocusNode.id || tgtId === activeFocusNode.id) {
        linkIds.add(l);
      } else if (
        (hop1NodeIds.has(srcId) && hop2NodeIds.has(tgtId)) ||
        (hop1NodeIds.has(tgtId) && hop2NodeIds.has(srcId))
      ) {
        hop2LinkIds.add(l);
      }
    });

    return { nodeIds, hop1NodeIds, hop2NodeIds, linkIds, hop2LinkIds };
  }, [activeFocusNode, graphData.links]);

  // Dynamically load Three.js and SpriteText (avoid SSR issues) + check WebGL support
  useEffect(() => {
    setMounted(true);
    const hasWebGL = checkWebGLAvailable();
    setWebglSupported(hasWebGL);
    if (!hasWebGL) return;

    Promise.all([import('three'), import('three-spritetext')]).then(([three, spriteText]) => {
      setThreeLib(three);
      setSpriteTextLib(() => spriteText.default);
    });
  }, []);

  // Fetch graph data, assign anatomical lobes via BFS, pre-position inside lobes, and enrich links
  useEffect(() => {
    let cancelled = false;

    const fetchGraph = async () => {
      try {
        let data: any;
        if (isLocalFirstMode()) {
          data = await getLocalGraphPayload();
        } else {
          try {
            const res = await fetch(`/api/graph${currentContextId ? `?parent=${currentContextId}` : ''}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            data = await res.json();
          } catch {
            // Seamless offline fallback to on-device IndexedDB graph
            data = await getLocalGraphPayload();
          }
        }
        if (cancelled) return;

        const rawNodes: Graph3DNode[] = data.nodes || [];
        const rawLinks = data.links || data.edges || [];

        // 1. Identify Root User Node & Node Lookup
        const rootNode = rawNodes.find(n => n.isUser) || rawNodes[0];
        const rootId = rootNode?.id;
        const rawNodeById = new Map<string, Graph3DNode>();
        rawNodes.forEach(n => rawNodeById.set(n.id, n));

        // 2. Build undirected adjacency list
        const adj = new Map<string, string[]>();
        rawLinks.forEach((l: any) => {
          const s = typeof l.source === 'object' ? l.source.id : String(l.source);
          const t = typeof l.target === 'object' ? l.target.id : String(l.target);
          if (!adj.has(s)) adj.set(s, []);
          if (!adj.has(t)) adj.set(t, []);
          adj.get(s)!.push(t);
          adj.get(t)!.push(s);
        });

        // 3. BFS from Root for outward link depth orientation
        const nodeDepth = new Map<string, number>();
        if (rootId) {
          nodeDepth.set(rootId, 0);
          const depthQueue: string[] = [rootId];
          while (depthQueue.length > 0) {
            const currId = depthQueue.shift()!;
            const currDepth = nodeDepth.get(currId) ?? 0;
            for (const neighborId of adj.get(currId) || []) {
              if (!nodeDepth.has(neighborId)) {
                nodeDepth.set(neighborId, currDepth + 1);
                depthQueue.push(neighborId);
              }
            }
          }
        }

        // 4. Anatomical Lobe Inheritance BFS starting from Level 1 Domain Hubs
        const nodeLobeMap = new Map<string, BrainLobeId>();
        const lobeQueue: string[] = [];

        if (rootId) {
          nodeLobeMap.set(rootId, 'limbic');
        }

        for (const n of rawNodes) {
          const role = getNodeRole(n);
          if (role === 'hub') {
            const hubLobe = mapEntityToBrainLobe({
              name: n.name,
              type: n.type,
              isDomainHub: true,
              domainName: n.name,
            });
            nodeLobeMap.set(n.id, hubLobe);
            lobeQueue.push(n.id);
          }
        }

        while (lobeQueue.length > 0) {
          const currId = lobeQueue.shift()!;
          const currLobe = nodeLobeMap.get(currId)!;
          for (const neighborId of adj.get(currId) || []) {
            if (neighborId === rootId || nodeLobeMap.has(neighborId)) continue;
            nodeLobeMap.set(neighborId, currLobe);
            lobeQueue.push(neighborId);
          }
        }

        // 5. Assign lobeId, role, and pre-position every node strictly inside its lobe BEFORE warmupTicks
        const positionedNodes: Graph3DNode[] = rawNodes.map(n => {
          const role = getNodeRole(n);
          const lobeId: BrainLobeId =
            nodeLobeMap.get(n.id) ??
            mapEntityToBrainLobe({
              name: n.name,
              type: n.type,
              isUser: n.isUser,
              isDomainHub: role === 'hub',
              domainName: (n as any).props?.domain,
            });
          nodeLobeMap.set(n.id, lobeId);

          const pos = { x: 0, y: 0, z: 0 };
          if (role !== 'user') {
            const lobe = BRAIN_LOBES[lobeId] ?? BRAIN_LOBES.frontal;
            const rand = createSeededRandom(hashString(n.id || n.name || 'node'));
            const spread = role === 'hub' ? 0.28 : role === 'category' ? 0.55 : 0.78;
            pos.x = lobe.center.x + (rand() * 2 - 1) * lobe.radii.rx * spread;
            pos.y = lobe.center.y + (rand() * 2 - 1) * lobe.radii.ry * spread;
            pos.z = lobe.center.z + (rand() * 2 - 1) * lobe.radii.rz * spread;
          }
          clampNodeToBrainLobe(pos, lobeId, role);

          return {
            ...n,
            lobeId,
            nodeRole: role,
            x: pos.x,
            y: pos.y,
            z: pos.z,
            ...(role === 'user' ? { fx: 0, fy: 0, fz: 0 } : {}),
          };
        });

        // 6. Orient EVERY link outward and tag lobe/tension synapse metadata
        const enrichedLinks: Graph3DLink[] = rawLinks.map((l: any, idx: number) => {
          let s = typeof l.source === 'object' ? l.source.id : String(l.source);
          let t = typeof l.target === 'object' ? l.target.id : String(l.target);

          let dS = nodeDepth.get(s) ?? 1;
          const dT = nodeDepth.get(t) ?? 1;

          if (dS > dT) {
            const temp = s;
            s = t;
            t = temp;
            dS = dT;
          }

          const srcNode = rawNodeById.get(s);
          const dstNode = rawNodeById.get(t);
          const srcLobe = nodeLobeMap.get(s) ?? 'frontal';
          const dstLobe = nodeLobeMap.get(t) ?? 'frontal';
          const isCrossLobe =
            srcLobe !== dstLobe && s !== rootId && t !== rootId;
          const isTensionLink = Boolean(srcNode?.isTension || dstNode?.isTension);

          const rand = createSeededRandom(getLinkHash({ source: s, target: t }, idx));
          const offset = rand();
          const speed = 0.001 + rand() * 0.0025;
          const width = dS === 0 ? 1.4 : dS === 1 ? 1.1 : 0.8;
          const hasParticle = isCrossLobe || isTensionLink ? rand() < 0.55 : rand() < 0.32;
          const synapseColor = isTensionLink
            ? '#fb923c'
            : isCrossLobe
              ? '#c084fc'
              : SPARK_PALETTE[Math.floor(rand() * SPARK_PALETTE.length)];

          return {
            ...l,
            source: s,
            target: t,
            __srcLobe: srcLobe,
            __dstLobe: dstLobe,
            __isCrossLobe: isCrossLobe,
            __isTensionLink: isTensionLink,
            __hasParticle: hasParticle,
            __particleOffset: offset,
            __particleSpeed: speed,
            __particleWidth: width,
            __synapseColor: synapseColor,
          };
        });

        if (cancelled) return;
        setGraphData({
          nodes: positionedNodes,
          links: enrichedLinks,
        });
        onGraphLoadedRef.current?.({
          nodeCount: positionedNodes.length,
          edgeCount: enrichedLinks.length,
          nodes: positionedNodes.map((n) => ({
            id: n.id,
            name: n.name,
            type: n.type,
            summary: n.summary,
            brainLobe: n.lobeId ?? n.brainLobe,
            isUser: n.isUser,
            isDomainHub: n.isDomainHub,
            isCategory: n.isCategory,
            isTension: n.isTension,
            tensionHeadline: n.tensionHeadline,
            connectionCount: n.connectionCount,
            startDate: n.startDate,
            createdAt: n.createdAt,
          })),
        });
      } catch (err) {
        console.error('Failed to load graph:', err);
        if (!cancelled) {
          onGraphLoadedRef.current?.({ nodeCount: 0, edgeCount: 0 });
        }
      }
    };

    fetchGraph();
    return () => {
      cancelled = true;
    };
  }, [currentContextId, graphRefreshToken]);

  // Configure Neural Atlas, ambient starfield, 6 anatomical lobe clouds/labels, lighting & controls
  useEffect(() => {
    if (!isGraphReady || !fgRef.current || !threeLib || !spriteTextLib) return;

    const fg = fgRef.current;
    const THREE = threeLib;
    const SpriteText = spriteTextLib;
    const scene = fg.scene?.();
    const controls = fg.controls?.();
    if (!scene || !controls) return;

    // OrbitControls configuration
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.minDistance = 40;
    controls.maxDistance = 750;
    controls.autoRotateSpeed = 0.25;
    controls.enabled = cameraModeRef.current === 'orbit';
    controls.autoRotate = cameraModeRef.current === 'orbit' && isAutoOrbitRef.current;

    // Set initial camera framing once ready
    if (!hasInitializedCameraRef.current) {
      hasInitializedCameraRef.current = true;
      if (cameraModeRef.current === 'orbit') {
        controls.target.set(
          DEFAULT_ORBIT_CAMERA.target.x,
          DEFAULT_ORBIT_CAMERA.target.y,
          DEFAULT_ORBIT_CAMERA.target.z
        );
        fg.cameraPosition(
          DEFAULT_ORBIT_CAMERA.position,
          DEFAULT_ORBIT_CAMERA.target,
          0
        );
        controls.update?.();
        emitAngles(
          computeAnglesFromDirection(
            DEFAULT_ORBIT_CAMERA.target.x - DEFAULT_ORBIT_CAMERA.position.x,
            DEFAULT_ORBIT_CAMERA.target.y - DEFAULT_ORBIT_CAMERA.position.y,
            DEFAULT_ORBIT_CAMERA.target.z - DEFAULT_ORBIT_CAMERA.position.z
          )
        );
      } else {
        applyInsidePose();
      }
    }

    // Mount anatomical brain cortex shell & white-matter connectome fiber tracts
    let atlas: NeuralAtlasBuildResult | null = null;
    if (!scene.getObjectByName('neural-atlas-brain')) {
      atlas = buildNeuralAtlasGroup(THREE);
      atlas.setMode(cameraModeRef.current);
      atlasRef.current = atlas;
      scene.add(atlas.group);
    }

    // Add ambient cosmic starfield strictly outside the cortex shell (inner radius 280)
    let starfield: any = null;
    let starGeometry: any = null;
    let starMaterial: any = null;
    if (!scene.getObjectByName('ambient-cosmic-starfield')) {
      const starRand = createSeededRandom(101);
      const starCount = 1200;
      starGeometry = new THREE.BufferGeometry();
      const starPositions = new Float32Array(starCount * 3);
      const starColors = new Float32Array(starCount * 3);

      for (let i = 0; i < starCount; i++) {
        const r = 280 + starRand() * 520;
        const theta = starRand() * Math.PI * 2;
        const phi = Math.acos(2 * starRand() - 1);

        starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        starPositions[i * 3 + 2] = r * Math.cos(phi);

        const brightness = 0.2 + starRand() * 0.7;
        starColors[i * 3] = brightness * 0.85;
        starColors[i * 3 + 1] = brightness * 0.95;
        starColors[i * 3 + 2] = brightness;
      }

      starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

      starMaterial = new THREE.PointsMaterial({
        size: 1.2,
        vertexColors: true,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      });

      starfield = new THREE.Points(starGeometry, starMaterial);
      starfield.name = 'ambient-cosmic-starfield';
      starfield.raycast = () => {};
      scene.add(starfield);
    }

    // 6 Anatomical Lobe Particle Clouds + Soft Volumetric Glow Spheres
    let nebulaGroup: any = null;
    const nebulaDisposables: Array<{ dispose: () => void }> = [];
    const lobeVisuals = lobeVisualsRef.current;
    if (!scene.getObjectByName('cognitive-nebulae')) {
      nebulaGroup = new THREE.Group();
      nebulaGroup.name = 'cognitive-nebulae';
      const nebRand = createSeededRandom(409);

      for (const lobe of BRAIN_LOBE_LIST) {
        const pointCount = 160;
        const nebGeo = new THREE.BufferGeometry();
        const nebPos = new Float32Array(pointCount * 3);

        for (let j = 0; j < pointCount; j++) {
          const u = nebRand() * 2 - 1;
          const theta = nebRand() * Math.PI * 2;
          const rScale = Math.cbrt(nebRand()) * 0.72;
          const sinPhi = Math.sqrt(Math.max(0, 1 - u * u));
          const pt = {
            x: lobe.center.x + sinPhi * Math.cos(theta) * lobe.radii.rx * rScale,
            y: lobe.center.y + u * lobe.radii.ry * rScale,
            z: lobe.center.z + sinPhi * Math.sin(theta) * lobe.radii.rz * rScale,
          };
          clampPointToBrainShell(pt, lobe.id, 0.82);
          nebPos[j * 3] = pt.x;
          nebPos[j * 3 + 1] = pt.y;
          nebPos[j * 3 + 2] = pt.z;
        }

        nebGeo.setAttribute('position', new THREE.BufferAttribute(nebPos, 3));
        const pointsMat = new THREE.PointsMaterial({
          size: 3.3,
          color: lobe.color,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const nebPoints = new THREE.Points(nebGeo, pointsMat);
        nebPoints.raycast = () => {};
        nebulaGroup.add(nebPoints);

        // Soft volumetric lobe glow sphere
        const glowGeo = new THREE.SphereGeometry(1, 20, 16);
        const glowMat = new THREE.MeshBasicMaterial({
          color: lobe.color,
          transparent: true,
          opacity: 0.045,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.BackSide,
        });
        const glowMesh = new THREE.Mesh(glowGeo, glowMat);
        glowMesh.position.set(lobe.center.x, lobe.center.y, lobe.center.z);
        glowMesh.scale.set(
          lobe.radii.rx * 0.76,
          lobe.radii.ry * 0.76,
          lobe.radii.rz * 0.76
        );
        glowMesh.raycast = () => {};
        nebulaGroup.add(glowMesh);

        lobeVisuals.set(lobe.id, { pointsMat, glowMat });
        nebulaDisposables.push(nebGeo, pointsMat, glowGeo, glowMat);
      }

      nebulaGroupRef.current = nebulaGroup;
      scene.add(nebulaGroup);
    }

    // 6 Floating Anatomical Region Labels
    let labelGroup: any = null;
    const lobeLabels = lobeLabelsRef.current;
    if (!scene.getObjectByName('lobe-region-labels')) {
      labelGroup = new THREE.Group();
      labelGroup.name = 'lobe-region-labels';

      for (const lobe of BRAIN_LOBE_LIST) {
        const label = new SpriteText(lobe.shortLabel);
        label.color = lobe.color;
        label.textHeight = 3.1;
        label.fontSize = 84;
        label.fontWeight = '700';
        label.strokeWidth = 1.6;
        label.strokeColor = 'rgba(3, 3, 8, 0.9)';
        label.fontFace = 'JetBrains Mono, -apple-system, system-ui, sans-serif';
        label.backgroundColor = 'rgba(3, 3, 12, 0.35)';
        label.borderRadius = 4;
        label.padding = [1.2, 2.6];
        label.position.set(lobe.labelAnchor.x, lobe.labelAnchor.y, lobe.labelAnchor.z);
        label.raycast = () => {};
        if (label.material) {
          label.material.transparent = true;
          label.material.opacity = cameraModeRef.current === 'inside' ? 0.85 : 0.62;
          label.material.depthWrite = false;
        }
        lobeLabels.set(lobe.id, label);
        labelGroup.add(label);
      }

      scene.add(labelGroup);
    }

    // Directional and ambient lighting for specular gloss
    let lightGroup: any = null;
    if (!scene.getObjectByName('ambient-cosmic-lighting')) {
      lightGroup = new THREE.Group();
      lightGroup.name = 'ambient-cosmic-lighting';
      lightGroup.add(new THREE.AmbientLight(0xffffff, 0.9));

      const dirLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
      dirLight.position.set(150, 200, 100);
      lightGroup.add(dirLight);

      const rimLight = new THREE.DirectionalLight(0x818cf8, 1.0);
      rimLight.position.set(-150, -150, -100);
      lightGroup.add(rimLight);

      scene.add(lightGroup);
    }

    // Single shared rAF loop for neural pulsing, orbital rings, smooth hover brake, and memory-foam spring-back
    const BASE_AUTO_ROTATE_SPEED = 0.25;
    lastSceneFrameTimeRef.current = performance.now();
    const animateLiveScene = (now: number) => {
      const dt = Math.min(
        0.1,
        Math.max(0.001, (now - lastSceneFrameTimeRef.current) * 0.001)
      );
      lastSceneFrameTimeRef.current = now;
      const t = now * 0.001;
      const liveScene = fgRef.current?.scene?.();
      const liveControls = fgRef.current?.controls?.();

      // Smooth inertial deceleration to 0 when hovering/selecting/focusing, and gentle spin-up on release
      if (liveControls && cameraModeRef.current === 'orbit') {
        const shouldRotate =
          isAutoOrbitRef.current &&
          !hoveredNodeRef.current &&
          !selectedNodeRef.current &&
          !focusedLobeRef.current;
        const targetSpeed = shouldRotate ? BASE_AUTO_ROTATE_SPEED : 0;
        const currentSpeed = autoRotateSpeedRef.current;
        // Faster velvet brake on hover (~0.65s to full stop), gentler acceleration when resuming
        const dampingRate = targetSpeed === 0 ? 5.2 : 2.6;
        const alpha = 1 - Math.exp(-dampingRate * dt);
        let nextSpeed = currentSpeed + (targetSpeed - currentSpeed) * alpha;

        if (targetSpeed === 0 && nextSpeed < 0.0015) {
          nextSpeed = 0;
        } else if (targetSpeed > 0 && Math.abs(targetSpeed - nextSpeed) < 0.001) {
          nextSpeed = targetSpeed;
        }

        autoRotateSpeedRef.current = nextSpeed;
        liveControls.autoRotateSpeed = nextSpeed;
        liveControls.autoRotate = nextSpeed > 0;
      }

      if (nebulaGroupRef.current) {
        const np = nebulaGroupRef.current.position;
        np.x += (0 - np.x) * 0.05;
        np.y += (0 - np.y) * 0.05;
        np.z += (0 - np.z) * 0.05;
      }

      if (liveScene) {
        liveScene.traverse((obj: any) => {
          const pulse = obj.userData?.pulseTarget;
          if (!pulse) return;

          if (pulse.kind === 'core' && obj.material) {
            const wave = Math.sin(t * pulse.speed + pulse.phase);
            obj.material.emissiveIntensity = pulse.baseIntensity * (1 + 0.24 * wave);
          } else if (pulse.kind === 'halo' && obj.material) {
            const wave = 0.5 + 0.5 * Math.sin(t * pulse.speed + pulse.phase);
            obj.material.opacity = pulse.baseOpacity * (0.72 + 0.52 * wave);
            const s = 1 + 0.08 * wave;
            obj.scale.set(s, s, s);
          } else if (pulse.kind === 'tension' && obj.material) {
            const wave = 0.5 + 0.5 * Math.sin(t * pulse.speed + pulse.phase);
            obj.material.opacity = pulse.baseOpacity * (0.62 + 0.68 * wave);
            const s = 1 + 0.14 * wave;
            obj.scale.set(s, s, s);
          } else if (pulse.kind === 'ring1' || pulse.kind === 'hubRing') {
            obj.rotation.z = t * pulse.speed;
          } else if (pulse.kind === 'ring2') {
            obj.rotation.y = t * pulse.speed;
          }
        });
      }

      pulseAnimRef.current = requestAnimationFrame(animateLiveScene);
    };
    pulseAnimRef.current = requestAnimationFrame(animateLiveScene);

    return () => {
      if (pulseAnimRef.current !== null) {
        cancelAnimationFrame(pulseAnimRef.current);
        pulseAnimRef.current = null;
      }
      if (atlas) {
        scene.remove(atlas.group);
        atlas.dispose();
        if (atlasRef.current === atlas) atlasRef.current = null;
      }
      if (starfield) {
        scene.remove(starfield);
        starGeometry?.dispose();
        starMaterial?.dispose();
      }
      if (nebulaGroup) {
        scene.remove(nebulaGroup);
        nebulaDisposables.forEach(d => d.dispose());
        lobeVisuals.clear();
        if (nebulaGroupRef.current === nebulaGroup) nebulaGroupRef.current = null;
      }
      if (labelGroup) {
        scene.remove(labelGroup);
        lobeLabels.clear();
      }
      if (lightGroup) {
        scene.remove(lightGroup);
      }
    };
  }, [isGraphReady, threeLib, spriteTextLib, applyInsidePose, emitAngles]);

  // Sync lobe glow clouds & 3D labels when focusedLobe or cameraMode changes
  useEffect(() => {
    for (const lobe of BRAIN_LOBE_LIST) {
      const visuals = lobeVisualsRef.current.get(lobe.id);
      const label = lobeLabelsRef.current.get(lobe.id);
      const isFocused = focusedLobe === lobe.id;
      const hasLobeFocus = Boolean(focusedLobe);

      if (visuals) {
        visuals.pointsMat.opacity = hasLobeFocus ? (isFocused ? 0.36 : 0.05) : 0.16;
        visuals.glowMat.opacity = hasLobeFocus ? (isFocused ? 0.14 : 0.015) : 0.045;
      }
      if (label) {
        if (label.material) {
          label.material.opacity = hasLobeFocus
            ? isFocused
              ? 0.98
              : 0.22
            : cameraMode === 'inside'
              ? 0.85
              : 0.62;
        }
        label.textHeight = hasLobeFocus && isFocused ? 3.9 : 3.1;
      }
    }
  }, [focusedLobe, cameraMode, isGraphReady]);

  // Hard containment helper (runs on every tick, stop, and drag)
  const clampAllNodesToBrain = useCallback(() => {
    const brainLobeForce = fgRef.current?.d3Force?.('brainLobe') as
      | { clampNodes?: () => void }
      | undefined;
    brainLobeForce?.clampNodes?.();
  }, []);

  // Configure D3 physics & brainLobe containment force when graph data changes
  useEffect(() => {
    if (!isGraphReady || !fgRef.current || graphData.nodes.length === 0) return;
    const fg = fgRef.current;

    fg.d3Force?.('charge')?.strength((node: Graph3DNode) => {
      if (node.isUser) return -160;
      if (node.nodeRole === 'hub' || node.isDomainHub) return -110;
      if (node.nodeRole === 'category' || node.isCategory) return -65;
      return -36 - Math.min(24, (node.connectionCount || 0) * 3);
    });

    fg.d3Force?.('link')?.distance((link: any) => {
      const src = typeof link.source === 'object' ? link.source : null;
      const tgt = typeof link.target === 'object' ? link.target : null;
      if (src?.isUser || tgt?.isUser) return 54;
      if (src?.isDomainHub || tgt?.isDomainHub) return 34;
      if (src?.isCategory || tgt?.isCategory) return 24;
      return 18;
    });

    fg.d3Force?.('center')?.strength(0.02);

    const createBrainLobeForce = () => {
      let nodesRef: Graph3DNode[] = [];
      const force = (alpha: number) => {
        for (const node of nodesRef) {
          const role = node.nodeRole ?? getNodeRole(node);
          const lobeId: BrainLobeId = node.lobeId ?? 'frontal';
          if (role === 'user') {
            node.x = 0;
            node.y = 0;
            node.z = 0;
            node.vx = 0;
            node.vy = 0;
            node.vz = 0;
            continue;
          }

          const lobe = BRAIN_LOBES[lobeId] ?? BRAIN_LOBES.frontal;
          const pull = role === 'hub' ? 0.26 : role === 'category' ? 0.16 : 0.08;
          const k = pull * alpha;

          const nx = Number.isFinite(node.x) ? (node.x as number) : lobe.center.x;
          const ny = Number.isFinite(node.y) ? (node.y as number) : lobe.center.y;
          const nz = Number.isFinite(node.z) ? (node.z as number) : lobe.center.z;

          node.vx = (node.vx || 0) + (lobe.center.x - nx) * k;
          node.vy = (node.vy || 0) + (lobe.center.y - ny) * k;
          node.vz = (node.vz || 0) + (lobe.center.z - nz) * k;

          const pos = { x: nx, y: ny, z: nz };
          clampNodeToBrainLobe(pos, lobeId, role);
          node.x = pos.x;
          node.y = pos.y;
          node.z = pos.z;
        }
      };
      force.initialize = (initNodes: Graph3DNode[]) => {
        nodesRef = initNodes || [];
        clampSimulationNodes(nodesRef);
      };
      force.clampNodes = () => {
        clampSimulationNodes(nodesRef);
      };
      return force;
    };

    fg.d3Force?.('brainLobe', createBrainLobeForce());
    clampAllNodesToBrain();
    fg.d3ReheatSimulation?.();
  }, [isGraphReady, graphData, clampAllNodesToBrain]);

  // Handle Orbit <-> Inside 360° transitions & atlas opacity sync
  useEffect(() => {
    atlasRef.current?.setMode(cameraMode);

    if (!isGraphReady || !fgRef.current) return;
    const prevMode = prevCameraModeRef.current;
    if (prevMode === cameraMode) return;
    prevCameraModeRef.current = cameraMode;

    const fg = fgRef.current;
    const controls = fg.controls?.();

    if (cameraMode === 'inside') {
      if (controls) {
        controls.enabled = false;
        controls.autoRotate = false;
      }
      fg.refresh?.();
      insidePoseRef.current = {
        position: { ...DEFAULT_INSIDE_POSE.position },
        yaw: DEFAULT_INSIDE_POSE.yaw,
        pitch: DEFAULT_INSIDE_POSE.pitch,
      };
      const fwd = computeForwardVector(DEFAULT_INSIDE_POSE.yaw, DEFAULT_INSIDE_POSE.pitch);
      fg.cameraPosition(
        DEFAULT_INSIDE_POSE.position,
        {
          x: DEFAULT_INSIDE_POSE.position.x + fwd.x * 100,
          y: DEFAULT_INSIDE_POSE.position.y + fwd.y * 100,
          z: DEFAULT_INSIDE_POSE.position.z + fwd.z * 100,
        },
        0
      );
      applyInsidePose();
    } else {
      if (insideRafRef.current !== null) {
        cancelAnimationFrame(insideRafRef.current);
        insideRafRef.current = null;
      }
      pressedKeysRef.current.clear();

      if (controls) {
        controls.enabled = true;
        controls.autoRotate = isAutoOrbitRef.current;
        controls.target.set(
          DEFAULT_ORBIT_CAMERA.target.x,
          DEFAULT_ORBIT_CAMERA.target.y,
          DEFAULT_ORBIT_CAMERA.target.z
        );
      }
      fg.refresh?.();
      fg.cameraPosition(
        DEFAULT_ORBIT_CAMERA.position,
        DEFAULT_ORBIT_CAMERA.target,
        800
      );
    }
  }, [isGraphReady, cameraMode, applyInsidePose]);

  // Emit throttled angle telemetry in Orbit mode
  useEffect(() => {
    if (!isGraphReady || cameraMode !== 'orbit' || !fgRef.current) return;
    const controls = fgRef.current.controls?.();
    if (!controls?.addEventListener) return;

    const updateOrbitAngles = () => {
      const camera = fgRef.current?.camera?.();
      const ctrls = fgRef.current?.controls?.();
      if (!camera || !ctrls?.target) return;
      const dx = ctrls.target.x - camera.position.x;
      const dy = ctrls.target.y - camera.position.y;
      const dz = ctrls.target.z - camera.position.z;
      emitAngles(computeAnglesFromDirection(dx, dy, dz));
    };

    updateOrbitAngles();
    controls.addEventListener('change', updateOrbitAngles);
    return () => {
      controls.removeEventListener('change', updateOrbitAngles);
    };
  }, [isGraphReady, cameraMode, emitAngles]);

  // Inside 360° first-person look-around, wheel travel, and WASD/Arrow rAF movement loop
  useEffect(() => {
    if (!isGraphReady || cameraMode !== 'inside') return;
    const container = graphContainerRef.current;
    if (!container) return;

    const pressedKeys = pressedKeysRef.current;
    let activeDrag: { lastX: number; lastY: number; dragDist: number } | null = null;

    const isTextEntryElement = (el: Element | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return true;
      if (tag === 'INPUT') {
        const inputType = (el as HTMLInputElement).type.toLowerCase();
        return !['range', 'button', 'checkbox', 'radio', 'submit', 'reset'].includes(inputType);
      }
      return false;
    };

    const isFormTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activeDrag) return;
      const dx = e.clientX - activeDrag.lastX;
      const dy = e.clientY - activeDrag.lastY;
      activeDrag.lastX = e.clientX;
      activeDrag.lastY = e.clientY;
      activeDrag.dragDist += Math.hypot(dx, dy);

      if (activeDrag.dragDist > 3) {
        const pose = insidePoseRef.current;
        pose.yaw += dx * 0.005;
        pose.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pose.pitch + dy * 0.005));
        applyInsidePose();
      }
    };

    const endDrag = () => {
      activeDrag = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLElement && !isTextEntryElement(activeEl)) {
        activeEl.blur();
      }

      activeDrag = { lastX: e.clientX, lastY: e.clientY, dragDist: 0 };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = Math.max(-24, Math.min(24, -e.deltaY * 0.08));
      if (step === 0) return;
      const pose = insidePoseRef.current;
      const fwd = computeForwardVector(pose.yaw, pose.pitch);
      pose.position.x += fwd.x * step;
      pose.position.y += fwd.y * step;
      pose.position.z += fwd.z * step;
      clampInsideBrain(pose.position);
      applyInsidePose();
    };

    const shouldIgnoreKey = (e: KeyboardEvent): boolean => {
      if (isInputBlockedRef.current) return true;
      if (e.metaKey || e.ctrlKey || e.altKey) return true;
      if (isFormTarget(e.target) || isFormTarget(document.activeElement)) return true;
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreKey(e)) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === 'Escape') {
        e.preventDefault();
        pressedKeys.clear();
        onChangeCameraModeRef.current?.('orbit');
        return;
      }
      if (
        key === 'w' ||
        key === 'a' ||
        key === 's' ||
        key === 'd' ||
        key === 'ArrowUp' ||
        key === 'ArrowDown' ||
        key === 'ArrowLeft' ||
        key === 'ArrowRight'
      ) {
        e.preventDefault();
        pressedKeys.add(key);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      pressedKeys.delete(key);
    };

    const onWindowBlur = () => {
      pressedKeys.clear();
      endDrag();
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    let lastTime = performance.now();
    const MOVE_SPEED = 95;
    const TURN_SPEED = 1.6;

    const tick = (now: number) => {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.065);
      lastTime = now;

      if (isInputBlockedRef.current) {
        pressedKeys.clear();
      } else if (pressedKeys.size > 0) {
        const keys = pressedKeys;
        const pose = insidePoseRef.current;
        let changed = false;

        if (keys.has('ArrowLeft')) {
          pose.yaw += TURN_SPEED * dt;
          changed = true;
        }
        if (keys.has('ArrowRight')) {
          pose.yaw -= TURN_SPEED * dt;
          changed = true;
        }
        if (keys.has('ArrowUp')) {
          pose.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pose.pitch + TURN_SPEED * dt));
          changed = true;
        }
        if (keys.has('ArrowDown')) {
          pose.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pose.pitch - TURN_SPEED * dt));
          changed = true;
        }

        const fwd = computeForwardVector(pose.yaw, pose.pitch);
        const right = computeRightVector(pose.yaw);

        if (keys.has('w')) {
          pose.position.x += fwd.x * MOVE_SPEED * dt;
          pose.position.y += fwd.y * MOVE_SPEED * dt;
          pose.position.z += fwd.z * MOVE_SPEED * dt;
          changed = true;
        }
        if (keys.has('s')) {
          pose.position.x -= fwd.x * MOVE_SPEED * dt;
          pose.position.y -= fwd.y * MOVE_SPEED * dt;
          pose.position.z -= fwd.z * MOVE_SPEED * dt;
          changed = true;
        }
        if (keys.has('d')) {
          pose.position.x += right.x * MOVE_SPEED * dt;
          pose.position.z += right.z * MOVE_SPEED * dt;
          changed = true;
        }
        if (keys.has('a')) {
          pose.position.x -= right.x * MOVE_SPEED * dt;
          pose.position.z -= right.z * MOVE_SPEED * dt;
          changed = true;
        }

        if (changed) {
          clampInsideBrain(pose.position);
          applyInsidePose();
        }
      }

      insideRafRef.current = requestAnimationFrame(tick);
    };

    insideRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (insideRafRef.current !== null) {
        cancelAnimationFrame(insideRafRef.current);
        insideRafRef.current = null;
      }
      pressedKeys.clear();
      endDrag();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [isGraphReady, cameraMode, applyInsidePose]);

  const flyToNode = useCallback(
    (node: Graph3DNode) => {
      if (!fgRef.current) return;

      const targetX = node.x ?? 0;
      const targetY = node.y ?? 0;
      const targetZ = node.z ?? 0;

      if (cameraModeRef.current === 'inside') {
        const pos = insidePoseRef.current.position;
        const dx = targetX - pos.x;
        const dy = targetY - pos.y;
        const dz = targetZ - pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist >= 1e-4) {
          insidePoseRef.current.yaw = Math.atan2(dx, dz);
          insidePoseRef.current.pitch = Math.max(
            -MAX_PITCH,
            Math.min(MAX_PITCH, Math.asin(Math.max(-1, Math.min(1, dy / dist))))
          );
          applyInsidePose();
        }
        return;
      }

      const desiredDistance = node.isUser ? 140 : node.isDomainHub ? 100 : 75;

      let currentCam: { x: number; y: number; z: number } = { ...DEFAULT_ORBIT_CAMERA.position };
      try {
        if (typeof fgRef.current.cameraPosition === 'function') {
          const cam = fgRef.current.cameraPosition();
          if (cam && typeof cam.x === 'number') {
            currentCam = cam;
          }
        }
      } catch {
        // fallback
      }

      let dx = currentCam.x - targetX;
      let dy = currentCam.y - targetY;
      let dz = currentCam.z - targetZ;
      let currentDist = Math.hypot(dx, dy, dz);

      if (currentDist < 5) {
        dx = 0;
        dy = 30;
        dz = desiredDistance;
        currentDist = Math.hypot(dx, dy, dz);
      }

      const norm = desiredDistance / currentDist;
      const newCamPos = {
        x: targetX + dx * norm,
        y: targetY + dy * norm,
        z: targetZ + dz * norm,
      };

      const controls = fgRef.current.controls?.();
      if (controls) {
        controls.target.set(targetX, targetY, targetZ);
      }

      fgRef.current.cameraPosition(
        newCamPos,
        { x: targetX, y: targetY, z: targetZ },
        1000
      );
    },
    [applyInsidePose]
  );

  const flyToLobe = useCallback(
    (lobeId: BrainLobeId) => {
      if (!fgRef.current) return;
      const lobe = BRAIN_LOBES[lobeId];
      if (!lobe) return;

      if (cameraModeRef.current === 'inside') {
        const pos = insidePoseRef.current.position;
        const dx = lobe.center.x - pos.x;
        const dy = lobe.center.y - pos.y;
        const dz = lobe.center.z - pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist >= 1e-4) {
          insidePoseRef.current.yaw = Math.atan2(dx, dz);
          insidePoseRef.current.pitch = Math.max(
            -MAX_PITCH,
            Math.min(MAX_PITCH, Math.asin(Math.max(-1, Math.min(1, dy / dist))))
          );
          applyInsidePose();
        }
        return;
      }

      const controls = fgRef.current.controls?.();
      if (controls) {
        controls.autoRotate = false;
        controls.target.set(lobe.center.x, lobe.center.y, lobe.center.z);
      }

      fgRef.current.cameraPosition(
        {
          x: lobe.center.x + lobe.cameraOffset.x,
          y: lobe.center.y + lobe.cameraOffset.y,
          z: lobe.center.z + lobe.cameraOffset.z,
        },
        lobe.center,
        950
      );
    },
    [applyInsidePose]
  );

  // Handle interactive lobe focus changes
  useEffect(() => {
    if (!isGraphReady || !fgRef.current) return;

    if (focusedLobe) {
      prevFocusedLobeRef.current = focusedLobe;
      flyToLobe(focusedLobe);
      return;
    }

    if (prevFocusedLobeRef.current !== null) {
      prevFocusedLobeRef.current = null;
      if (cameraModeRef.current === 'orbit' && !selectedNodeRef.current) {
        const controls = fgRef.current.controls?.();
        if (controls) {
          controls.autoRotate = isAutoOrbitRef.current;
          controls.target.set(
            DEFAULT_ORBIT_CAMERA.target.x,
            DEFAULT_ORBIT_CAMERA.target.y,
            DEFAULT_ORBIT_CAMERA.target.z
          );
        }
        fgRef.current.cameraPosition(
          DEFAULT_ORBIT_CAMERA.position,
          DEFAULT_ORBIT_CAMERA.target,
          850
        );
      }
    }
  }, [focusedLobe, isGraphReady, flyToLobe]);

  // Handle legacy focusedNodeId prop
  useEffect(() => {
    if (!isGraphReady || !focusedNodeId || !fgRef.current || graphData.nodes.length === 0) return;
    const target = graphData.nodes.find(n => n.id === focusedNodeId);
    if (target) {
      flyToNode(target);
      setSelectedNode(target);
    }
  }, [isGraphReady, focusedNodeId, graphData.nodes, flyToNode]);

  // Handle cold-load & citation NodeFocusRequest (id or name + nonce)
  useEffect(() => {
    if (!isGraphReady || graphData.nodes.length === 0 || !focusRequest) return;
    if (lastHandledFocusNonceRef.current === focusRequest.nonce) return;

    const target = resolveTargetNode(focusRequest, graphData.nodes);
    if (!target) return;

    lastHandledFocusNonceRef.current = focusRequest.nonce;
    playNodeTone(target.type, Boolean(target.isTension));

    const controls = fgRef.current?.controls?.();
    if (controls) controls.autoRotate = false;

    setSelectedNode(target);
    if (typeof window !== 'undefined') {
      setCardPos({ x: window.innerWidth * 0.5, y: window.innerHeight * 0.44 });
    }
    flyToNode(target);
  }, [isGraphReady, graphData.nodes, focusRequest, flyToNode]);

  const zoomIn = useCallback(() => {
    if (!fgRef.current) return;
    if (cameraModeRef.current === 'inside') {
      const pose = insidePoseRef.current;
      const fwd = computeForwardVector(pose.yaw, pose.pitch);
      pose.position.x += fwd.x * 25;
      pose.position.y += fwd.y * 25;
      pose.position.z += fwd.z * 25;
      clampInsideBrain(pose.position);
      applyInsidePose();
      return;
    }

    const currentCam = fgRef.current.cameraPosition();
    const controls = fgRef.current.controls?.();
    const target = controls?.target || { x: 0, y: 0, z: 0 };

    const dx = currentCam.x - target.x;
    const dy = currentCam.y - target.y;
    const dz = currentCam.z - target.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 50) {
      fgRef.current.cameraPosition(
        {
          x: target.x + dx * 0.75,
          y: target.y + dy * 0.75,
          z: target.z + dz * 0.75,
        },
        target,
        350
      );
    }
  }, [applyInsidePose]);

  const zoomOut = useCallback(() => {
    if (!fgRef.current) return;
    if (cameraModeRef.current === 'inside') {
      const pose = insidePoseRef.current;
      const fwd = computeForwardVector(pose.yaw, pose.pitch);
      pose.position.x -= fwd.x * 25;
      pose.position.y -= fwd.y * 25;
      pose.position.z -= fwd.z * 25;
      clampInsideBrain(pose.position);
      applyInsidePose();
      return;
    }

    const currentCam = fgRef.current.cameraPosition();
    const controls = fgRef.current.controls?.();
    const target = controls?.target || { x: 0, y: 0, z: 0 };

    const dx = currentCam.x - target.x;
    const dy = currentCam.y - target.y;
    const dz = currentCam.z - target.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 700) {
      fgRef.current.cameraPosition(
        {
          x: target.x + dx * 1.35,
          y: target.y + dy * 1.35,
          z: target.z + dz * 1.35,
        },
        target,
        350
      );
    }
  }, [applyInsidePose]);

  const resetCamera = useCallback(() => {
    if (!fgRef.current) return;
    setSelectedNode(null);
    onFocusLobe?.(null);

    if (cameraModeRef.current === 'inside') {
      insidePoseRef.current = {
        position: { ...DEFAULT_INSIDE_POSE.position },
        yaw: DEFAULT_INSIDE_POSE.yaw,
        pitch: DEFAULT_INSIDE_POSE.pitch,
      };
      applyInsidePose();
      return;
    }

    const controls = fgRef.current.controls?.();
    if (controls) {
      controls.autoRotate = isAutoOrbitRef.current;
      controls.target.set(
        DEFAULT_ORBIT_CAMERA.target.x,
        DEFAULT_ORBIT_CAMERA.target.y,
        DEFAULT_ORBIT_CAMERA.target.z
      );
    }
    fgRef.current.cameraPosition(
      DEFAULT_ORBIT_CAMERA.position,
      DEFAULT_ORBIT_CAMERA.target,
      1000
    );
  }, [applyInsidePose, onFocusLobe]);

  // ---- Custom 3D Node Rendering (Distinct Cortical & Synaptic Forms) ----
  const renderNode = useCallback(
    (nodeObj: any) => {
      const node = nodeObj as Graph3DNode;
      if (!threeLib || !spriteTextLib) return new threeLib!.Group();

      if (isNodeFuture(node)) {
        return new threeLib.Group();
      }

      const THREE = threeLib;
      const SpriteText = spriteTextLib;
      const group = new THREE.Group();

      const role = node.nodeRole ?? getNodeRole(node);
      const isUser = role === 'user';
      const isDomainHub = role === 'hub';
      const isCategory = role === 'category';
      const lobeId: BrainLobeId = node.lobeId ?? 'frontal';
      const lobeColor = BRAIN_LOBES[lobeId]?.color ?? '#38bdf8';

      const isFocusActive = Boolean(activeFocusNode);
      const isThisActiveNode = activeFocusNode?.id === node.id;
      const isHop1Neighbor = connectedState.hop1NodeIds.has(node.id);
      const isHop2Neighbor = connectedState.hop2NodeIds.has(node.id);
      const isConnectedNeighbor = isHop1Neighbor || isHop2Neighbor;
      const isLensMatch = matchesLens(node, activeLens);
      const isLobeMatch = !focusedLobe || isUser || lobeId === focusedLobe;

      const isHighlighted = Boolean(
        highlightedEntityNames &&
          highlightedEntityNames.length > 0 &&
          highlightedEntityNames.some(target => {
            const term = target.toLowerCase().trim();
            if (!term) return false;
            return (
              (node.name && node.name.toLowerCase().includes(term)) ||
              (node.id && node.id.toLowerCase() === term) ||
              (node.aliases &&
                Array.isArray(node.aliases) &&
                node.aliases.some((a: string) => a.toLowerCase().includes(term)))
            );
          })
      );

      const isOverviewQuietLeaf =
        cameraMode === 'orbit' &&
        !isFocusActive &&
        !focusedLobe &&
        activeLens === 'all' &&
        !(highlightedEntityNames && highlightedEntityNames.length > 0) &&
        !isUser &&
        !isDomainHub &&
        !isCategory &&
        !node.isTension &&
        (Boolean(node.isEpisodicDetail) || (node.connectionCount || 0) <= 1);

      const isDimmed =
        (isFocusActive && !isThisActiveNode && !isConnectedNeighbor) ||
        (!isLensMatch && !isHighlighted) ||
        (!isLobeMatch && !isThisActiveNode && !isHighlighted) ||
        isOverviewQuietLeaf;

      let colorHex = CATEGORY_COLORS[node.type] || CATEGORY_COLORS.other;
      if (isUser) colorHex = '#ffffff';
      else if (isDomainHub) colorHex = lobeColor;
      else if (isCategory) colorHex = lobeColor;

      const salienceFactor = typeof node.salience === 'number' ? node.salience : 0.45;
      const recencyFactor = typeof node.recency === 'number' ? node.recency : 0.85;

      let baseRadius = Math.max(
        0.68,
        Math.min(1.52, 0.68 + salienceFactor * 0.52 + (node.connectionCount || 0) * 0.06)
      );
      if (isUser) baseRadius = 3.2;
      else if (isDomainHub) baseRadius = 2.1;
      else if (isCategory) baseRadius = 1.45;

      if (isThisActiveNode) {
        baseRadius *= 1.28;
      }

      const phase = ((hashString(node.id || node.name || '0') % 1000) / 1000) * Math.PI * 2;
      const pulseSpeed = isUser ? 1.8 : isDomainHub ? 1.5 : 1.15;
      const rKey = baseRadius.toFixed(2);
      const nodeType = (node.type || 'other').toLowerCase();

      // 1. Distinct Cached Geometry per Role & Entity Type
      let shapeKind = 'tetra';
      if (isUser) shapeKind = 'user-ico';
      else if (isDomainHub) shapeKind = 'hub-dodec';
      else if (isCategory) shapeKind = 'cat-hex';
      else if (nodeType === 'person') shapeKind = 'person-soma';
      else if (nodeType === 'place') shapeKind = 'place-beacon';
      else if (nodeType === 'movie' || nodeType === 'show' || nodeType === 'book') shapeKind = 'media-prism';
      else if (nodeType === 'restaurant' || nodeType === 'dish') shapeKind = 'culinary-torus';
      else if (nodeType === 'org' || nodeType === 'school') shapeKind = 'org-octa';

      const geoKey = `${shapeKind}-${rKey}`;
      if (!geoCache.has(geoKey)) {
        switch (shapeKind) {
          case 'user-ico':
            geoCache.set(geoKey, new THREE.IcosahedronGeometry(baseRadius, 1));
            break;
          case 'hub-dodec':
            geoCache.set(geoKey, new THREE.DodecahedronGeometry(baseRadius));
            break;
          case 'cat-hex':
            geoCache.set(
              geoKey,
              new THREE.CylinderGeometry(baseRadius * 0.82, baseRadius * 0.82, baseRadius * 1.35, 6)
            );
            break;
          case 'person-soma':
            geoCache.set(geoKey, new THREE.SphereGeometry(baseRadius * 0.94, 16, 16));
            break;
          case 'place-beacon':
            geoCache.set(geoKey, new THREE.OctahedronGeometry(baseRadius, 0));
            break;
          case 'media-prism':
            geoCache.set(
              geoKey,
              new THREE.BoxGeometry(baseRadius * 1.32, baseRadius * 1.32, baseRadius * 1.32)
            );
            break;
          case 'culinary-torus':
            geoCache.set(
              geoKey,
              new THREE.TorusGeometry(baseRadius * 0.82, baseRadius * 0.3, 10, 20)
            );
            break;
          case 'org-octa':
            geoCache.set(geoKey, new THREE.OctahedronGeometry(baseRadius * 1.05, 0));
            break;
          default:
            geoCache.set(geoKey, new THREE.TetrahedronGeometry(baseRadius * 1.22, 0));
            break;
        }
      }

      const leafGlow = Number((0.36 + 0.44 * recencyFactor).toFixed(2));
      const baseIntensity = isDimmed
        ? 0.08
        : isHighlighted
          ? 2.6
          : isThisActiveNode
            ? 2.0
            : isHop2Neighbor && isFocusActive
              ? 0.95
              : isUser
                ? 1.5
                : isDomainHub
                  ? 1.15
                  : isCategory
                    ? 0.85
                    : leafGlow;

      const coreMat = new THREE.MeshStandardMaterial({
        color: isUser ? '#ffffff' : isHop2Neighbor && isFocusActive ? '#e9d5ff' : colorHex,
        emissive: isUser
          ? '#38bdf8'
          : isHighlighted
            ? '#00f0ff'
            : isHop2Neighbor && isFocusActive
              ? '#c084fc'
              : colorHex,
        emissiveIntensity: baseIntensity,
        roughness: 0.14,
        metalness: 0.9,
        flatShading: shapeKind !== 'person-soma' && shapeKind !== 'culinary-torus',
        transparent: isDimmed || (isHop2Neighbor && isFocusActive),
        opacity: isDimmed ? 0.14 : isHop2Neighbor && isFocusActive ? 0.78 : 1.0,
      });

      const coreMesh = new THREE.Mesh(geoCache.get(geoKey)!, coreMat);
      if (shapeKind === 'place-beacon') {
        coreMesh.scale.set(0.85, 1.45, 0.85);
      } else if (shapeKind === 'media-prism') {
        coreMesh.rotation.set(Math.PI / 4, Math.PI / 4, 0);
      } else if (shapeKind === 'culinary-torus') {
        coreMesh.rotation.x = Math.PI / 3;
      }

      if (!isDimmed) {
        coreMesh.userData.pulseTarget = {
          kind: 'core',
          baseIntensity,
          phase,
          speed: pulseSpeed,
        };
      }
      group.add(coreMesh);

      // Type-specific structural accents
      if (shapeKind === 'person-soma') {
        const dendriticKey = `person-dendrite-${rKey}`;
        if (!geoCache.has(dendriticKey)) {
          geoCache.set(
            dendriticKey,
            new THREE.TorusGeometry(baseRadius * 1.34, baseRadius * 0.12, 8, 24)
          );
        }
        const dendMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: isDimmed ? 0.08 : 0.6,
          blending: THREE.AdditiveBlending,
        });
        const dendMesh = new THREE.Mesh(geoCache.get(dendriticKey)!, dendMat);
        dendMesh.rotation.set(Math.PI / 2.6, Math.PI / 5, 0);
        group.add(dendMesh);
      } else if (shapeKind === 'org-octa') {
        const orgRingKey = `org-ring-${rKey}`;
        if (!geoCache.has(orgRingKey)) {
          geoCache.set(
            orgRingKey,
            new THREE.RingGeometry(baseRadius * 1.32, baseRadius * 1.45, 24)
          );
        }
        const orgRingMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isDimmed ? 0.08 : 0.52,
          blending: THREE.AdditiveBlending,
        });
        const orgRing = new THREE.Mesh(geoCache.get(orgRingKey)!, orgRingMat);
        orgRing.rotation.x = Math.PI / 2.3;
        group.add(orgRing);
      }

      // 2. Outer ethereal glow halo (additive blended)
      const glowRadius =
        baseRadius * (isUser ? 1.55 : isDomainHub ? 1.42 : isCategory ? 1.28 : 1.2);
      const glowGeoKey = `glow-${glowRadius.toFixed(2)}`;
      if (!geoCache.has(glowGeoKey)) {
        geoCache.set(glowGeoKey, new THREE.SphereGeometry(glowRadius, 14, 14));
      }
      const baseHaloOpacity = isDimmed
        ? 0.02
        : isThisActiveNode
          ? 0.62
          : isUser
            ? 0.38
            : isDomainHub
              ? 0.28
              : isCategory
                ? 0.2
                : 0.12;

      const glowMat = new THREE.MeshBasicMaterial({
        color: isUser ? '#38bdf8' : colorHex,
        transparent: true,
        opacity: baseHaloOpacity,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
      });
      const haloMesh = new THREE.Mesh(geoCache.get(glowGeoKey)!, glowMat);
      if (!isDimmed && (isUser || isDomainHub || isThisActiveNode || isHighlighted)) {
        haloMesh.userData.pulseTarget = {
          kind: 'halo',
          baseOpacity: baseHaloOpacity,
          phase,
          speed: pulseSpeed,
        };
      }
      group.add(haloMesh);

      // Outer Spotlight Flare if highlighted by Sparring copilot or citation
      if (isHighlighted) {
        const hlRadius = baseRadius * 2.2;
        const hlGeoKey = `highlight-${hlRadius.toFixed(2)}`;
        if (!geoCache.has(hlGeoKey)) {
          geoCache.set(hlGeoKey, new THREE.SphereGeometry(hlRadius, 14, 14));
        }
        const hlMat = new THREE.MeshBasicMaterial({
          color: '#00f0ff',
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        group.add(new THREE.Mesh(geoCache.get(hlGeoKey)!, hlMat));
      }

      // 3. Root User Node: Dual Counter-Rotating Quantum Orbital Rings & Outer Corona
      if (isUser) {
        const ringGeoKey1 = 'user-quantum-ring-1';
        if (!geoCache.has(ringGeoKey1)) {
          geoCache.set(ringGeoKey1, new THREE.RingGeometry(baseRadius * 1.55, baseRadius * 1.68, 48));
        }
        const ringMat1 = new THREE.MeshBasicMaterial({
          color: '#00f0ff',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isDimmed ? 0.15 : 0.8,
          blending: THREE.AdditiveBlending,
        });
        const ringMesh1 = new THREE.Mesh(geoCache.get(ringGeoKey1)!, ringMat1);
        ringMesh1.rotation.x = Math.PI / 2.5;
        ringMesh1.rotation.y = Math.PI / 6;
        ringMesh1.userData.pulseTarget = { kind: 'ring1', speed: 0.45 };
        group.add(ringMesh1);

        const ringGeoKey2 = 'user-quantum-ring-2';
        if (!geoCache.has(ringGeoKey2)) {
          geoCache.set(ringGeoKey2, new THREE.RingGeometry(baseRadius * 1.8, baseRadius * 1.9, 48));
        }
        const ringMat2 = new THREE.MeshBasicMaterial({
          color: '#818cf8',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isDimmed ? 0.1 : 0.55,
          blending: THREE.AdditiveBlending,
        });
        const ringMesh2 = new THREE.Mesh(geoCache.get(ringGeoKey2)!, ringMat2);
        ringMesh2.rotation.x = -Math.PI / 3.0;
        ringMesh2.rotation.z = Math.PI / 4;
        ringMesh2.userData.pulseTarget = { kind: 'ring2', speed: -0.35 };
        group.add(ringMesh2);

        const outerGlowGeoKey = 'user-outer-corona';
        if (!geoCache.has(outerGlowGeoKey)) {
          geoCache.set(outerGlowGeoKey, new THREE.SphereGeometry(baseRadius * 2.4, 16, 16));
        }
        const outerCoronaMat = new THREE.MeshBasicMaterial({
          color: '#818cf8',
          transparent: true,
          opacity: isDimmed ? 0.02 : 0.14,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        group.add(new THREE.Mesh(geoCache.get(outerGlowGeoKey)!, outerCoronaMat));
      } else if (isDomainHub) {
        const hubRingGeoKey = `hub-ring-${rKey}`;
        if (!geoCache.has(hubRingGeoKey)) {
          geoCache.set(hubRingGeoKey, new THREE.RingGeometry(baseRadius * 1.4, baseRadius * 1.5, 36));
        }
        const hubRingMat = new THREE.MeshBasicMaterial({
          color: lobeColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isDimmed ? 0.1 : 0.58,
          blending: THREE.AdditiveBlending,
        });
        const hubRingMesh = new THREE.Mesh(geoCache.get(hubRingGeoKey)!, hubRingMat);
        hubRingMesh.rotation.x = Math.PI / 2.2;
        hubRingMesh.userData.pulseTarget = { kind: 'hubRing', speed: 0.25 };
        group.add(hubRingMesh);
      }

      // 4. Tension additive shell (pulsing)
      if (node.isTension) {
        const tensionRadius = baseRadius * 1.85;
        const tensionGeoKey = `tension-${tensionRadius.toFixed(2)}`;
        if (!geoCache.has(tensionGeoKey)) {
          geoCache.set(tensionGeoKey, new THREE.SphereGeometry(tensionRadius, 14, 14));
        }

        const tensionColor =
          node.tensionSeverity === 'critical'
            ? '#f43f5e'
            : node.tensionSeverity === 'moderate'
              ? '#f59e0b'
              : '#ef4444';
        const baseTensionOpacity = isDimmed ? 0.1 : 0.52;
        const tensionMat = new THREE.MeshBasicMaterial({
          color: tensionColor,
          transparent: true,
          opacity: baseTensionOpacity,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        const tensionMesh = new THREE.Mesh(geoCache.get(tensionGeoKey)!, tensionMat);
        if (!isDimmed) {
          tensionMesh.userData.pulseTarget = {
            kind: 'tension',
            baseOpacity: baseTensionOpacity,
            phase,
            speed: 2.8,
          };
        }
        group.add(tensionMesh);
      }

      // 4b. Amygdala Flashbulb Corona (emotionally unforgettable memory anchor)
      if (!isUser && !isDomainHub && !isCategory && node.affect?.isFlashbulb && !node.isTension) {
        const fbRadius = baseRadius * 1.68;
        const fbKey = `flashbulb-${fbRadius.toFixed(2)}`;
        if (!geoCache.has(fbKey)) {
          geoCache.set(fbKey, new THREE.SphereGeometry(fbRadius, 14, 14));
        }
        const fbMat = new THREE.MeshBasicMaterial({
          color: '#fbbf24',
          transparent: true,
          opacity: isDimmed ? 0.06 : 0.34,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        const fbMesh = new THREE.Mesh(geoCache.get(fbKey)!, fbMat);
        if (!isDimmed) {
          fbMesh.userData.pulseTarget = {
            kind: 'halo',
            baseOpacity: 0.34,
            phase,
            speed: 1.6,
          };
        }
        group.add(fbMesh);
      }

      // 5. Floating Typography Labels (decluttered: show leaf labels on hover/focus, 1-hop, top 2-hop, lobe-focus, or high centrality)
      const shouldShowLabel =
        isUser ||
        isDomainHub ||
        isThisActiveNode ||
        isHighlighted ||
        isHop1Neighbor ||
        (isHop2Neighbor && isFocusActive) ||
        (isCategory && (!isFocusActive || isLobeMatch)) ||
        (!isFocusActive &&
          isLensMatch &&
          isLobeMatch &&
          (focusedLobe ? (node.connectionCount || 0) >= 2 : (node.connectionCount || 0) >= 3));

      if (shouldShowLabel) {
        const sprite = new SpriteText(node.name || node.id);
        sprite.color = isDimmed
          ? 'rgba(255, 255, 255, 0.15)'
          : isHighlighted || isThisActiveNode
            ? '#00f0ff'
            : isUser
              ? '#ffffff'
              : isDomainHub
                ? lobeColor
                : isCategory
                  ? '#e2e8f0'
                  : 'rgba(255, 255, 255, 0.85)';

        sprite.textHeight =
          (isThisActiveNode || isHighlighted ? 1.25 : 1.0) *
          (isUser ? 2.2 : isDomainHub ? 1.65 : isCategory ? 1.25 : 0.95);
        sprite.fontSize = 90;
        sprite.fontWeight = isHighlighted ? '700' : '600';
        sprite.strokeWidth = 1.8;
        sprite.strokeColor = 'rgba(0, 0, 0, 0.9)';
        sprite.fontFace = 'JetBrains Mono, -apple-system, system-ui, sans-serif';
        sprite.backgroundColor = undefined;
        sprite.padding = 0;
        sprite.position.set(
          0,
          baseRadius + (isUser ? 2.8 : isDomainHub ? 2.1 : isCategory ? 1.6 : 1.15),
          0
        );
        group.add(sprite);
      }

      return group;
    },
    [
      threeLib,
      spriteTextLib,
      activeFocusNode,
      connectedState,
      isNodeFuture,
      activeLens,
      focusedLobe,
      cameraMode,
      highlightedEntityNames,
    ]
  );

  // ---- Interactions ----
  const handleNodeRightClick = useCallback(
    (node: any) => {
      setContextHistory(prev => [...prev, currentContextId || 'root']);
      setCurrentContextId(node.id);
    },
    [currentContextId]
  );

  const navigateUp = useCallback(() => {
    if (contextHistory.length === 0) return;
    const prevContext = contextHistory[contextHistory.length - 1];
    setContextHistory(prev => prev.slice(0, -1));
    setCurrentContextId(prevContext === 'root' ? null : prevContext);
  }, [contextHistory]);

  const handleNodeClick = useCallback(
    (node: any, event: MouseEvent) => {
      playNodeTone(node.type, Boolean(node.isTension));

      const controls = fgRef.current?.controls?.();
      if (controls) controls.autoRotate = false;

      setSelectedNode(node as Graph3DNode);
      setCardPos({ x: event.clientX, y: event.clientY });
      flyToNode(node as Graph3DNode);
    },
    [flyToNode]
  );

  const handleNodeHover = useCallback((node: any) => {
    if (typeof document !== 'undefined') {
      document.body.style.cursor = node ? 'pointer' : 'default';
    }
    const nextNode = (node as Graph3DNode | null) || null;
    hoveredNodeRef.current = nextNode;
    setHoveredNode(nextNode);
  }, []);

  const handleBackgroundClick = useCallback(() => {
    setSelectedNode(null);
    setHoveredNode(null);
    const controls = fgRef.current?.controls?.();
    if (controls) controls.autoRotate = cameraMode === 'orbit' && isAutoOrbit;
  }, [cameraMode, isAutoOrbit]);

  const isLinkFuture = useCallback(
    (link: any): boolean => {
      if (temporalThreshold === null || temporalThreshold === undefined) return false;
      const src = typeof link.source === 'object' ? link.source : nodeMap.get(link.source);
      const tgt = typeof link.target === 'object' ? link.target : nodeMap.get(link.target);
      return isNodeFuture(src) || isNodeFuture(tgt);
    },
    [temporalThreshold, nodeMap, isNodeFuture]
  );

  const isLinkLensActive = useCallback(
    (link: any): boolean => {
      if (!activeLens || activeLens === 'all') return true;
      const src = typeof link.source === 'object' ? link.source : nodeMap.get(link.source);
      const tgt = typeof link.target === 'object' ? link.target : nodeMap.get(link.target);
      if (!src || !tgt) return true;
      return matchesLens(src, activeLens) || matchesLens(tgt, activeLens);
    },
    [activeLens, nodeMap]
  );

  const isLinkLobeActive = useCallback(
    (link: any): boolean => {
      if (!focusedLobe) return true;
      const src = typeof link.source === 'object' ? link.source : nodeMap.get(link.source);
      const tgt = typeof link.target === 'object' ? link.target : nodeMap.get(link.target);
      if (!src || !tgt) return true;
      return (
        src.lobeId === focusedLobe ||
        tgt.lobeId === focusedLobe ||
        Boolean(src.isUser && tgt.lobeId === focusedLobe) ||
        Boolean(tgt.isUser && src.lobeId === focusedLobe)
      );
    },
    [focusedLobe, nodeMap]
  );

  // ---- Differentiated Synaptic Filaments ----
  const linkColor = useCallback(
    (link: any) => {
      if (isLinkFuture(link)) return 'rgba(0, 0, 0, 0)';

      const srcId = typeof link.source === 'object' ? link.source.id : link.source;
      const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
      if (activeFocusNode) {
        if (srcId === activeFocusNode.id || tgtId === activeFocusNode.id) {
          return 'rgba(0, 240, 255, 0.85)';
        }
        if (connectedState.hop2LinkIds.has(link)) {
          return 'rgba(192, 132, 252, 0.56)';
        }
        return 'rgba(255, 255, 255, 0.02)';
      }

      if (!isLinkLensActive(link) || !isLinkLobeActive(link)) {
        return 'rgba(255, 255, 255, 0.015)';
      }

      if (link.__isTensionLink) {
        return 'rgba(251, 146, 60, 0.36)';
      }
      if (link.__isCrossLobe) {
        return 'rgba(192, 132, 252, 0.28)';
      }

      const lobeColor = BRAIN_LOBES[(link.__dstLobe || link.__srcLobe || 'frontal') as BrainLobeId]?.color;
      if (lobeColor) {
        // Convert #rrggbb to subtle rgba filament
        const hex = lobeColor.replace('#', '');
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, 0.16)`;
      }
      return 'rgba(148, 163, 184, 0.12)';
    },
    [activeFocusNode, connectedState, isLinkFuture, isLinkLensActive, isLinkLobeActive]
  );

  const linkWidth = useCallback(
    (link: any) => {
      if (isLinkFuture(link)) return 0;

      const srcId = typeof link.source === 'object' ? link.source.id : link.source;
      const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
      if (activeFocusNode && (srcId === activeFocusNode.id || tgtId === activeFocusNode.id)) {
        return 0.45;
      }
      if (activeFocusNode && connectedState.hop2LinkIds.has(link)) {
        return 0.26;
      }
      if (link.__isTensionLink) return 0.32;
      if (link.__isCrossLobe) return 0.24;
      const weight = typeof link.synapticWeight === 'number' ? link.synapticWeight : 0.45;
      return Math.min(0.36, Math.max(0.12, 0.11 + weight * 0.14));
    },
    [activeFocusNode, connectedState, isLinkFuture]
  );

  const linkParticles = useCallback(
    (link: any) => {
      if (isLinkFuture(link) || !isLinkLensActive(link) || !isLinkLobeActive(link)) return 0;

      if (activeFocusNode) {
        const srcId = typeof link.source === 'object' ? link.source.id : link.source;
        const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
        if (srcId === activeFocusNode.id || tgtId === activeFocusNode.id) {
          return 1;
        }
        if (connectedState.hop2LinkIds.has(link)) {
          return 1;
        }
        return 0;
      }

      return link.__hasParticle ? 1 : 0;
    },
    [activeFocusNode, connectedState, isLinkFuture, isLinkLensActive, isLinkLobeActive]
  );

  const linkParticleOffset = useCallback((link: any) => {
    return link.__particleOffset ?? 0;
  }, []);

  const linkParticleSpeed = useCallback(
    (link: any) => {
      if (activeFocusNode) {
        const srcId = typeof link.source === 'object' ? link.source.id : link.source;
        const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
        if (srcId === activeFocusNode.id || tgtId === activeFocusNode.id) {
          return 0.005;
        }
        if (connectedState.hop2LinkIds.has(link)) {
          return 0.0034;
        }
      }
      return link.__particleSpeed ?? 0.002;
    },
    [activeFocusNode, connectedState]
  );

  const linkParticleWidth = useCallback(
    (link: any) => {
      if (activeFocusNode) {
        const srcId = typeof link.source === 'object' ? link.source.id : link.source;
        const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
        if (srcId === activeFocusNode.id || tgtId === activeFocusNode.id) {
          return 0.75;
        }
        if (connectedState.hop2LinkIds.has(link)) {
          return 0.55;
        }
      }
      return link.__particleWidth ?? 1.1;
    },
    [activeFocusNode, connectedState]
  );

  const linkParticleColor = useCallback(
    (link: any) => {
      if (activeFocusNode) {
        const srcId = typeof link.source === 'object' ? link.source.id : link.source;
        const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
        if (srcId === activeFocusNode.id || tgtId === activeFocusNode.id) {
          return '#00f0ff';
        }
        if (connectedState.hop2LinkIds.has(link)) {
          return '#c084fc';
        }
      }
      return link.__synapseColor || '#00f0ff';
    },
    [activeFocusNode, connectedState]
  );

  const activeNodeForCard = useMemo(() => {
    if (!selectedNode) return null;
    return {
      id: selectedNode.id,
      x: selectedNode.x || 0,
      y: selectedNode.y || 0,
      label: selectedNode.name,
      type: selectedNode.type as any,
      isTension: selectedNode.isTension,
      tensionSeverity: selectedNode.tensionSeverity,
      tensionHeadline: selectedNode.tensionHeadline,
    };
  }, [selectedNode]);

  if (!mounted) return <div className="fixed inset-0 bg-[#030308]" />;

  if (!webglSupported) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#030308] p-6">
        <div className="max-w-md w-full rounded-2xl bg-black/70 backdrop-blur-2xl border border-cyan-500/25 p-6 text-center shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <div className="w-11 h-11 mx-auto mb-3 rounded-full bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300 text-sm font-mono">
            3D
          </div>
          <h2 className="text-base font-semibold text-white mb-1.5">
            WebGL Context Required for 3D Neural Atlas
          </h2>
          <p className="text-xs text-white/60 mb-4 leading-relaxed">
            Your browser or environment currently has WebGL disabled. Enable hardware acceleration or switch to a WebGL-capable browser to inspect the 3D brain.
          </p>
          <button
            type="button"
            onClick={() => setWebglSupported(checkWebGLAvailable())}
            className="px-4 py-2 rounded-full bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-mono tracking-wider transition-all"
          >
            RECHECK WEBGL
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#030308]">
      <WebGLErrorBoundary
        onRetry={() => {
          setIsGraphReady(false);
          setCanvasRetryKey(k => k + 1);
        }}
      >
        <div ref={graphContainerRef} className="w-full h-full">
          {threeLib && spriteTextLib && (
            <ForceGraph3D
              key={canvasRetryKey}
              ref={fgRef}
              graphData={graphData}
              backgroundColor="#030308"
              controlType="orbit"
              enableNavigationControls={cameraMode === 'orbit'}

              // Custom 3D node rendering
              nodeThreeObject={renderNode}
              nodeThreeObjectExtend={false}

              // Links (Outward Cascading Neural Synapses)
              linkCurvature={0.16}
              linkWidth={linkWidth}
              linkColor={linkColor}
              linkOpacity={1}
              linkDirectionalParticles={linkParticles}
              linkDirectionalParticleOffset={linkParticleOffset}
              linkDirectionalParticleWidth={linkParticleWidth}
              linkDirectionalParticleSpeed={linkParticleSpeed}
              linkDirectionalParticleColor={linkParticleColor}

              // Interactions
              onNodeClick={handleNodeClick}
              onNodeRightClick={handleNodeRightClick}
              onNodeHover={handleNodeHover}
              onBackgroundClick={handleBackgroundClick}
              enablePointerInteraction={true}
              enableNodeDrag={cameraMode === 'orbit'}
              onNodeDrag={(node: any, translate: any) => {
                const role = node.nodeRole ?? getNodeRole(node);
                const lobeId: BrainLobeId = node.lobeId ?? 'frontal';
                const pos = {
                  x: Number.isFinite(node.x) ? node.x : 0,
                  y: Number.isFinite(node.y) ? node.y : 0,
                  z: Number.isFinite(node.z) ? node.z : 0,
                };
                clampNodeToBrainLobe(pos, lobeId, role);
                node.x = pos.x;
                node.y = pos.y;
                node.z = pos.z;
                if (Number.isFinite(node.fx)) {
                  node.fx = pos.x;
                  node.fy = pos.y;
                  node.fz = pos.z;
                }

                if (cameraModeRef.current !== 'orbit') return;
                if (nebulaGroupRef.current && translate) {
                  const dampening = 0.8;
                  nebulaGroupRef.current.position.x += translate.x * dampening;
                  nebulaGroupRef.current.position.y += translate.y * dampening;
                  nebulaGroupRef.current.position.z += translate.z * dampening;
                }
              }}
              onNodeDragEnd={(node: any) => {
                const role = node.nodeRole ?? getNodeRole(node);
                const lobeId: BrainLobeId = node.lobeId ?? 'frontal';
                const pos = {
                  x: Number.isFinite(node.x) ? node.x : 0,
                  y: Number.isFinite(node.y) ? node.y : 0,
                  z: Number.isFinite(node.z) ? node.z : 0,
                };
                clampNodeToBrainLobe(pos, lobeId, role);
                node.x = pos.x;
                node.y = pos.y;
                node.z = pos.z;
                if (role !== 'user') {
                  delete node.fx;
                  delete node.fy;
                  delete node.fz;
                } else {
                  node.fx = 0;
                  node.fy = 0;
                  node.fz = 0;
                }
                clampAllNodesToBrain();
              }}
              onEngineTick={clampAllNodesToBrain}
              onEngineStop={clampAllNodesToBrain}

              // Performance
              warmupTicks={80}
              cooldownTicks={150}

              // Node ID field
              nodeId="id"
              nodeVal="val"
            />
          )}
        </div>
      </WebGLErrorBoundary>

      {contextHistory.length > 0 && (
        <button
          type="button"
          onClick={navigateUp}
          className="fixed top-36 left-6 z-20 px-3 py-1.5 rounded-full bg-black/55 hover:bg-white/10 backdrop-blur-xl border border-white/15 text-xs font-mono text-cyan-200 transition-all shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          ← Parent Graph
        </button>
      )}

      {activeNodeForCard && (
        <NodeCard
          node={activeNodeForCard}
          x={cardPos.x}
          y={cardPos.y}
          onClose={() => {
            setSelectedNode(null);
            const controls = fgRef.current?.controls?.();
            if (controls) controls.autoRotate = cameraMode === 'orbit' && isAutoOrbit;
          }}
          onViewProfile={onViewProfile}
        />
      )}

      {/* Floating 3D Navigation, Zoom & Controls Legend (Cybernetic Glass Visor) */}
      <div className="fixed bottom-24 left-6 z-20 flex flex-col gap-2 pointer-events-auto">
        <button
          onClick={resetCamera}
          className="p-2.5 rounded-full bg-black/40 hover:bg-white/10 backdrop-blur-xl border border-white/10 text-white/70 hover:text-white transition-all shadow-[0_8px_32px_rgba(0,0,0,0.5)] flex items-center justify-center group"
          title="Recenter Neural Map"
          aria-label="Recenter view"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="group-hover:rotate-45 transition-transform duration-300"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
        </button>

        {/* Cinematic Auto-Orbit Toggle */}
        <button
          onClick={onToggleAutoOrbit}
          className={`p-2.5 rounded-full backdrop-blur-xl border transition-all shadow-[0_8px_32px_rgba(0,0,0,0.5)] flex items-center justify-center group ${
            isAutoOrbit
              ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.3)]'
              : 'bg-black/40 hover:bg-white/10 border-white/10 text-white/50 hover:text-white'
          }`}
          title={isAutoOrbit ? 'Pause Orbit Rotation' : 'Start Cinematic Auto-Orbit'}
          aria-label="Toggle Orbit"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={isAutoOrbit ? 'animate-spin [animation-duration:12s]' : ''}
          >
            <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(45 12 12)"></ellipse>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
        </button>

        {/* Procedural Audio Haptics Toggle */}
        <button
          onClick={handleToggleAudio}
          className={`p-2.5 rounded-full backdrop-blur-xl border transition-all shadow-[0_8px_32px_rgba(0,0,0,0.5)] flex items-center justify-center group ${
            !audioMuted
              ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
              : 'bg-black/40 hover:bg-white/10 border-white/10 text-white/40 hover:text-white'
          }`}
          title={audioMuted ? 'Unmute Procedural Audio Haptics' : 'Mute Procedural Audio'}
          aria-label="Toggle Audio"
        >
          {!audioMuted ? (
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
            </svg>
          ) : (
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="1" y1="1" x2="23" y2="23"></line>
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
            </svg>
          )}
        </button>

        <div className="flex flex-col bg-black/40 backdrop-blur-xl border border-white/10 rounded-full overflow-hidden shadow-[0_8px_32px_rgba(0,0,0,0.5)]">
          <button
            onClick={zoomIn}
            className="p-2.5 hover:bg-white/10 text-white/70 hover:text-white transition-colors flex items-center justify-center"
            title="Zoom In"
            aria-label="Zoom in"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
          </button>
          <div className="h-[1px] w-full bg-white/10" />
          <button
            onClick={zoomOut}
            className="p-2.5 hover:bg-white/10 text-white/70 hover:text-white transition-colors flex items-center justify-center"
            title="Zoom Out"
            aria-label="Zoom out"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
          </button>
        </div>

        {/* Controls & Keyboard Shortcuts Help Toggle */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowControlsHelp(prev => !prev)}
            aria-expanded={showControlsHelp}
            aria-label="Controls and keyboard shortcuts"
            title="Controls & Shortcuts"
            className={`w-9 h-9 rounded-full backdrop-blur-xl border transition-all shadow-[0_8px_32px_rgba(0,0,0,0.5)] flex items-center justify-center text-xs font-mono font-bold ${
              showControlsHelp
                ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                : 'bg-black/45 hover:bg-white/10 border-white/10 text-white/65 hover:text-white'
            }`}
          >
            ?
          </button>

          {showControlsHelp && (
            <div className="absolute left-12 bottom-0 w-72 rounded-2xl bg-black/85 backdrop-blur-2xl border border-white/15 p-3.5 shadow-[0_16px_48px_rgba(0,0,0,0.75)] text-left">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-mono uppercase tracking-widest text-cyan-300">
                  Navigation & Shortcuts
                </span>
                <button
                  type="button"
                  onClick={() => setShowControlsHelp(false)}
                  className="text-white/40 hover:text-white text-xs px-1"
                  aria-label="Close shortcuts"
                >
                  ✕
                </button>
              </div>
              <div className="space-y-2 text-[11px] text-white/75 leading-relaxed">
                <div>
                  <span className="text-white font-semibold">Orbit Mode:</span> Drag to rotate · Scroll to zoom · Click node to inspect
                </div>
                <div>
                  <span className="text-white font-semibold">Inside 360°:</span> Drag to look ·{' '}
                  <kbd className="px-1 py-0.5 rounded bg-white/10 text-cyan-200 font-mono text-[10px]">WASD</kbd> / Arrows to fly ·{' '}
                  <kbd className="px-1 py-0.5 rounded bg-white/10 text-cyan-200 font-mono text-[10px]">Esc</kbd> exits
                </div>
                <div className="pt-1 border-t border-white/10 flex items-center justify-between">
                  <span>Search & Lobes</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-cyan-200 font-mono text-[10px]">
                    ⌘K / Ctrl+K
                  </kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>Quick-Spar Copilot</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-cyan-200 font-mono text-[10px]">
                    ⌘J / Ctrl+J
                  </kbd>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {cameraMode === 'inside' && (
        <div className="fixed bottom-24 left-20 z-20 pointer-events-none px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-xl border border-cyan-500/25 text-[11px] font-mono text-cyan-200/80 tracking-wide shadow-[0_8px_32px_rgba(0,0,0,0.5)]">
          Drag to look &middot; WASD move &middot; Esc exits
        </div>
      )}
    </div>
  );
}
