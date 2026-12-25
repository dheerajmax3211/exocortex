'use client'

import React, { useState, useEffect, useCallback } from 'react'
import HUD from './HUD'
import ExploreCanvas from './ExploreCanvas'
import Navigation from '@/components/ui/Navigation'
import FloatingAddButton from '@/components/ui/FloatingAddButton'
import BrainOmnibar from './BrainOmnibar'
import OnThisDaySheet from './OnThisDaySheet'
import EntityProfileSheet from './EntityProfileSheet'
import LivingMindPanel from './LivingMindPanel'
import DecisionSimulatorModal from './DecisionSimulatorModal'
import MorningBriefingModal from './MorningBriefingModal'
import NeuralLensBar, { NeuralLens } from './NeuralLensBar'
import TemporalScrubber from './TemporalScrubber'
import QuickSparDrawer from './QuickSparDrawer'
import OnboardingBanner from './OnboardingBanner'
import AddMemorySheet from '@/components/add/AddMemorySheet'
import MagicOnboardingModal from '@/components/onboarding/MagicOnboardingModal'
import LobeTelemetryCard, { LobeNodeItem } from './LobeTelemetryCard'
import ReliveStoryBar from './ReliveStoryBar'
import BrainDropzone from './BrainDropzone'
import WebClipperCard from '@/components/import/WebClipperCard'
import { playNodeTone } from '@/lib/audio/soundscapes'
import type {
  BrainLobeId,
  CameraMode,
  CameraAngles,
  EntityCitation,
  NodeFocusRequest,
} from '@/lib/graph/neural-atlas'

interface ExploreViewProps {
  nodeCount: number
  edgeCount: number
}

export default function ExploreView({ nodeCount, edgeCount }: ExploreViewProps) {
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [isOnThisDayOpen, setIsOnThisDayOpen] = useState(false)
  const [isMindOpen, setIsMindOpen] = useState(false)
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false)
  const [isBriefingOpen, setIsBriefingOpen] = useState(false)
  const [isQuickSparOpen, setIsQuickSparOpen] = useState(false)
  const [isAddMemoryOpen, setIsAddMemoryOpen] = useState(false)
  const [captureInitialText, setCaptureInitialText] = useState('')
  const [isMagicOnboardingOpen, setIsMagicOnboardingOpen] = useState(false)
  const [isWebClipperOpen, setIsWebClipperOpen] = useState(false)
  const [showLenses, setShowLenses] = useState(false)
  const [showTimeline, setShowTimeline] = useState(false)
  const [isOnboardingDismissed, setIsOnboardingDismissed] = useState(false)
  const [profileEntityId, setProfileEntityId] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] = useState<NodeFocusRequest | null>(null)
  const [focusedLobe, setFocusedLobe] = useState<BrainLobeId | null>(null)
  const [graphRefreshToken, setGraphRefreshToken] = useState(0)
  const [hasLoadedGraph, setHasLoadedGraph] = useState(false)
  const [liveEdgeCount, setLiveEdgeCount] = useState(edgeCount)
  const [graphNodes, setGraphNodes] = useState<LobeNodeItem[]>([])
  const [isReliving, setIsReliving] = useState(false)
  const [isRelivePaused, setIsRelivePaused] = useState(false)
  const [reliveIndex, setReliveIndex] = useState(0)

  // 4D Chronesthesia Temporal Scrubber state
  const [temporalThreshold, setTemporalThreshold] = useState<number | null>(null)
  const [isPlayingEvolution, setIsPlayingEvolution] = useState(false)

  // Multi-Perspective Neural Lens state
  const [activeLens, setActiveLens] = useState<NeuralLens>('all')

  // Live entity spotlighting from Quick-Spar drawer / citations
  const [highlightedEntities, setHighlightedEntities] = useState<string[]>([])

  // Cinematic Auto-Orbit state
  const [isAutoOrbit, setIsAutoOrbit] = useState(true)

  // Camera Mode ("Orbit" vs "Inside 360°") & HUD Angle Telemetry
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit')
  const [cameraAngles, setCameraAngles] = useState<CameraAngles>({ yawDeg: 0, pitchDeg: 0 })

  // Deep-link capture (/?capture=...), onboarding (/?onboarding=1), and macOS Tauri Option+Space quick-capture
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const cap = params.get('capture')
    if (cap) {
      setCaptureInitialText(cap)
      setIsAddMemoryOpen(true)
    }
    if (params.get('onboarding') === '1') {
      setIsMagicOnboardingOpen(true)
    }
    const onQuickCapture = () => {
      setIsAddMemoryOpen(true)
    }
    window.addEventListener('exocortex://quick-capture', onQuickCapture)

    // Wire native Tauri event listener if running inside compiled macOS desktop shell
    const tauriListen = (window as any)?.__TAURI__?.event?.listen
    let unlistenPromise: Promise<() => void> | null = null
    if (typeof tauriListen === 'function') {
      unlistenPromise = tauriListen('exocortex://quick-capture', () => {
        setIsAddMemoryOpen(true)
      })
    }

    return () => {
      window.removeEventListener('exocortex://quick-capture', onQuickCapture)
      if (unlistenPromise) {
        unlistenPromise.then((fn) => fn?.()).catch(() => {})
      }
    }
  }, [])

  // Live Synaptic Refresh when a memory is saved via FloatingAddButton without full page reload
  useEffect(() => {
    const onGraphUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ createdEntities?: string[] }>).detail
      setGraphRefreshToken(prev => prev + 1)
      const firstId = detail?.createdEntities?.[0]
      if (firstId) {
        setTimeout(() => {
          setFocusRequest({ id: firstId, nonce: Date.now() })
        }, 650)
      }
    }
    window.addEventListener('vb:graph-updated', onGraphUpdated)
    return () => window.removeEventListener('vb:graph-updated', onGraphUpdated)
  }, [])

  const isAnyOverlayOpen =
    isSearchOpen ||
    isOnThisDayOpen ||
    isMindOpen ||
    isSimulatorOpen ||
    isBriefingOpen ||
    isQuickSparOpen ||
    isAddMemoryOpen ||
    isMagicOnboardingOpen ||
    isWebClipperOpen ||
    Boolean(profileEntityId)

  // Real-time graph telemetry (lazy initializer avoids impure Date.now() during render)
  const [graphStats, setGraphStats] = useState(() => {
    const now = Date.now()
    return {
      minTimestamp: now - 365 * 24 * 3600 * 1000 * 2,
      maxTimestamp: now,
      activeNodesCount: nodeCount,
      totalNodesCount: nodeCount,
      tensionCount: 0,
    }
  })

  const handleStatsChange = useCallback((stats: {
    minTimestamp: number
    maxTimestamp: number
    activeNodesCount: number
    totalNodesCount: number
    tensionCount: number
  }) => {
    setGraphStats(prev => {
      if (
        prev.minTimestamp === stats.minTimestamp &&
        prev.maxTimestamp === stats.maxTimestamp &&
        prev.activeNodesCount === stats.activeNodesCount &&
        prev.totalNodesCount === stats.totalNodesCount &&
        prev.tensionCount === stats.tensionCount
      ) {
        return prev
      }
      return stats
    })
  }, [])

  const handleGraphLoaded = useCallback((stats: { nodeCount: number; edgeCount: number; nodes?: LobeNodeItem[] }) => {
    setHasLoadedGraph(true)
    setLiveEdgeCount(stats.edgeCount)
    if (stats.nodes) {
      setGraphNodes(stats.nodes)
    }
    setGraphStats(prev => ({
      ...prev,
      totalNodesCount: stats.nodeCount,
      activeNodesCount:
        prev.activeNodesCount <= 1 && stats.nodeCount > 1
          ? stats.nodeCount
          : prev.activeNodesCount,
    }))
  }, [])

  const reliveNodes = React.useMemo(() => {
    const candidates = graphNodes.filter(
      n => !n.isUser && !n.isDomainHub && !n.isCategory && (!focusedLobe || n.brainLobe === focusedLobe)
    )
    return [...candidates].sort((a, b) => {
      const ta = new Date(a.startDate || a.createdAt || 0).getTime()
      const tb = new Date(b.startDate || b.createdAt || 0).getTime()
      return ta - tb
    })
  }, [graphNodes, focusedLobe])

  const focusReliveStep = useCallback((node: LobeNodeItem | undefined) => {
    if (!node) return
    setFocusRequest({ id: node.id, name: node.name, nonce: Date.now() })
    setHighlightedEntities([node.name])
    playNodeTone(node.type, Boolean(node.isTension))
    const ts = new Date(node.startDate || node.createdAt || 0).getTime()
    if (!isNaN(ts) && ts > 0) {
      setTemporalThreshold(ts)
    }
  }, [])

  const startRelive = useCallback(() => {
    if (reliveNodes.length === 0) return
    setIsPlayingEvolution(false)
    setIsReliving(true)
    setIsRelivePaused(false)
    setReliveIndex(0)
    focusReliveStep(reliveNodes[0])
  }, [reliveNodes, focusReliveStep])

  const exitRelive = useCallback(() => {
    setIsReliving(false)
    setIsRelivePaused(false)
    setHighlightedEntities([])
    setTemporalThreshold(null)
  }, [])

  useEffect(() => {
    if (!isReliving) return
    if (reliveNodes.length === 0) {
      exitRelive()
      return
    }
    if (reliveIndex >= reliveNodes.length) {
      setReliveIndex(0)
      focusReliveStep(reliveNodes[0])
    }
  }, [isReliving, reliveNodes, reliveIndex, exitRelive, focusReliveStep])

  useEffect(() => {
    if (!isReliving || isRelivePaused || reliveNodes.length <= 1) return
    const timer = setInterval(() => {
      setReliveIndex(prev => {
        const next = (prev + 1) % reliveNodes.length
        focusReliveStep(reliveNodes[next])
        return next
      })
    }, 4500)
    return () => clearInterval(timer)
  }, [isReliving, isRelivePaused, reliveNodes, focusReliveStep])

  const handleFocusEntity = useCallback((citation: EntityCitation) => {
    if (!citation.id && !citation.name) return
    if (citation.name) {
      setHighlightedEntities([citation.name])
    }
    setFocusRequest({
      ...(citation.id ? { id: citation.id } : {}),
      ...(citation.name ? { name: citation.name } : {}),
      nonce: Date.now(),
    })
  }, [])

  // Deep-link support: /?focus=<entityIdOrName> from /ask citations
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const focusTarget = params.get('focus')?.trim()
    if (!focusTarget) return

    setFocusRequest({
      id: focusTarget,
      name: focusTarget,
      nonce: Date.now(),
    })
    setHighlightedEntities([focusTarget])

    params.delete('focus')
    const nextSearch = params.toString()
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
    window.history.replaceState({}, '', cleanUrl)
  }, [])

  // Auto-play neural evolution across time
  useEffect(() => {
    if (!isPlayingEvolution) return

    const { minTimestamp, maxTimestamp } = graphStats
    if (maxTimestamp <= minTimestamp) return

    const totalRange = maxTimestamp - minTimestamp
    const step = totalRange * 0.015

    const interval = setInterval(() => {
      setTemporalThreshold(prev => {
        const current = prev ?? minTimestamp
        const next = current + step
        if (next >= maxTimestamp) {
          setIsPlayingEvolution(false)
          return maxTimestamp
        }
        return next
      })
    }, 180)

    return () => clearInterval(interval)
  }, [isPlayingEvolution, graphStats])

  // Close Web Clipper modal on Escape
  useEffect(() => {
    if (!isWebClipperOpen) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsWebClipperOpen(false)
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [isWebClipperOpen])

  const handleToggleLenses = useCallback(() => {
    if (showLenses) {
      setShowLenses(false)
      setFocusedLobe(null)
    } else {
      setShowLenses(true)
    }
  }, [showLenses])

  // Keyboard shortcuts: Cmd+K (Search), Cmd+J (Quick-Spar Copilot)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setIsSearchOpen(prev => !prev)
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setIsQuickSparOpen(prev => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const showOnboarding =
    hasLoadedGraph && !isOnboardingDismissed && graphStats.totalNodesCount <= 1

  const effectiveNodeCount = hasLoadedGraph
    ? graphStats.activeNodesCount || graphStats.totalNodesCount
    : nodeCount

  return (
    <main className="flex min-h-screen flex-col items-center justify-between bg-[#030308] text-white overflow-hidden relative selection:bg-cyan-500/30">
      {/* Subtle cosmic vignette & atmosphere */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(56,189,248,0.08),rgba(0,0,0,0))] pointer-events-none z-10" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,rgba(129,140,248,0.05),rgba(0,0,0,0))] pointer-events-none z-10" />

      {/* Top Telemetry & Control HUD */}
      <HUD
        nodeCount={effectiveNodeCount}
        edgeCount={liveEdgeCount}
        onSearchClick={() => setIsSearchOpen(true)}
        cameraMode={cameraMode}
        onChangeCameraMode={setCameraMode}
        cameraAngles={cameraAngles}
        showLenses={showLenses}
        onToggleLenses={handleToggleLenses}
        showTimeline={showTimeline}
        onToggleTimeline={() => setShowTimeline(prev => !prev)}
        isReliving={isReliving}
        onToggleRelive={() => (isReliving ? exitRelive() : startRelive())}
        isMindOpen={isMindOpen}
        onToggleMind={() => setIsMindOpen(prev => !prev)}
        isSimulatorOpen={isSimulatorOpen}
        onToggleSimulator={() => setIsSimulatorOpen(prev => !prev)}
        isBriefingOpen={isBriefingOpen}
        onToggleBriefing={() => setIsBriefingOpen(prev => !prev)}
        isWebClipperOpen={isWebClipperOpen}
        onToggleWebClipper={() => setIsWebClipperOpen(prev => !prev)}
        isQuickSparOpen={isQuickSparOpen}
        onToggleQuickSpar={() => setIsQuickSparOpen(prev => !prev)}
      />

      {/* Floating Multi-Perspective Neural Lens & Anatomical Lobe Bar (on demand) */}
      {showLenses && (
        <NeuralLensBar
          activeLens={activeLens}
          onSelectLens={setActiveLens}
          tensionCount={graphStats.tensionCount}
          focusedLobe={focusedLobe}
          onSelectLobe={setFocusedLobe}
        />
      )}

      {/* 3D Force-Directed Neural Universe */}
      <div className="absolute inset-0 z-0">
        <ExploreCanvas
          onViewProfile={id => setProfileEntityId(id)}
          focusRequest={focusRequest}
          focusedLobe={focusedLobe}
          onFocusLobe={setFocusedLobe}
          graphRefreshToken={graphRefreshToken}
          onGraphLoaded={handleGraphLoaded}
          activeLens={activeLens}
          temporalThreshold={temporalThreshold}
          highlightedEntityNames={highlightedEntities}
          isAutoOrbit={isAutoOrbit}
          onToggleAutoOrbit={() => setIsAutoOrbit(prev => !prev)}
          onStatsChange={handleStatsChange}
          cameraMode={cameraMode}
          onChangeCameraMode={setCameraMode}
          onCameraAnglesChange={setCameraAngles}
          isInputBlocked={isAnyOverlayOpen}
        />
      </div>

      {/* Empty-State 1-Click Demo Brain Onboarding */}
      {showOnboarding && (
        <OnboardingBanner
          onSeedSuccess={stats => {
            setIsOnboardingDismissed(true)
            if (stats) {
              setLiveEdgeCount(stats.edgeCount)
              setGraphStats(prev => ({
                ...prev,
                activeNodesCount: stats.nodeCount,
                totalNodesCount: stats.nodeCount,
              }))
            }
            setGraphRefreshToken(prev => prev + 1)
          }}
          onAddMemory={() => setIsAddMemoryOpen(true)}
          onDismiss={() => setIsOnboardingDismissed(true)}
        />
      )}

      {/* Anatomical Lobe Telemetry Card */}
      {!isReliving && (
        <LobeTelemetryCard
          lobeId={focusedLobe}
          nodes={graphNodes}
          hasLensBar={showLenses}
          onClose={() => setFocusedLobe(null)}
          onSelectNode={node => handleFocusEntity({ id: node.id, name: node.name })}
          onReliveLobe={startRelive}
        />
      )}

      {/* Cinematic "Relive This Era" Story Mode */}
      <ReliveStoryBar
        isOpen={isReliving}
        nodes={reliveNodes}
        currentIndex={reliveIndex}
        isPaused={isRelivePaused}
        onTogglePause={() => setIsRelivePaused(p => !p)}
        onPrev={() => {
          if (reliveNodes.length === 0) return
          const prevIdx = (reliveIndex - 1 + reliveNodes.length) % reliveNodes.length
          setReliveIndex(prevIdx)
          focusReliveStep(reliveNodes[prevIdx])
        }}
        onNext={() => {
          if (reliveNodes.length === 0) return
          const nextIdx = (reliveIndex + 1) % reliveNodes.length
          setReliveIndex(nextIdx)
          focusReliveStep(reliveNodes[nextIdx])
        }}
        onExit={exitRelive}
      />

      {/* 4D Chronesthesia Temporal Scrubber Dock (on demand, hidden during Relive) */}
      {showTimeline && !isReliving && (
        <TemporalScrubber
          minTimestamp={graphStats.minTimestamp}
          maxTimestamp={graphStats.maxTimestamp}
          currentTimestamp={temporalThreshold ?? graphStats.maxTimestamp}
          onChange={setTemporalThreshold}
          isPlaying={isPlayingEvolution}
          onTogglePlay={() => setIsPlayingEvolution(prev => !prev)}
          activeCount={graphStats.activeNodesCount}
          totalCount={graphStats.totalNodesCount}
          isReliving={isReliving}
          onToggleRelive={() => (isReliving ? exitRelive() : startRelive())}
        />
      )}

      {/* Slide-Over Quick-Spar Copilot Drawer */}
      <QuickSparDrawer
        isOpen={isQuickSparOpen}
        onClose={() => setIsQuickSparOpen(false)}
        onHighlightEntities={entities => setHighlightedEntities(entities)}
        nodeCount={hasLoadedGraph ? graphStats.totalNodesCount : nodeCount}
        onFocusEntity={handleFocusEntity}
      />

      {/* Subtle Floating Brain Omnibar Launcher (only when no bottom tool/overlay is active) */}
      {!showTimeline && !isReliving && !showOnboarding && !isAnyOverlayOpen && (
        <button
          type="button"
          onClick={() => setIsSearchOpen(true)}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-2xl border border-white/15 hover:border-cyan-500/40 text-xs font-mono text-white/65 hover:text-white shadow-[0_8px_32px_rgba(0,0,0,0.6)] flex items-center gap-2.5 transition-all pointer-events-auto max-w-[90vw]"
        >
          <span className="text-cyan-400">✦</span>
          <span className="truncate">Ask anything, save a thought, or paste a URL...</span>
          <kbd className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded bg-white/10 border border-white/10 text-white/60">
            ⌘K
          </kbd>
        </button>
      )}

      {/* Unified Brain Omnibar (Ask, Save Memory, Clip URL, or Jump to Node) */}
      <BrainOmnibar
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectNode={id => {
          setIsSearchOpen(false)
          setFocusRequest({ id, nonce: Date.now() })
        }}
        onSelectLobe={lobe => {
          setFocusedLobe(lobe)
        }}
        onFocusEntity={handleFocusEntity}
        onGraphUpdated={createdIds => {
          setGraphRefreshToken(prev => prev + 1)
          const firstId = createdIds?.[0]
          if (firstId) {
            setTimeout(() => {
              setFocusRequest({ id: firstId, nonce: Date.now() })
            }, 650)
          }
        }}
      />

      {/* Historical Chronesthesia Sheet */}
      <OnThisDaySheet
        isOpen={isOnThisDayOpen}
        onClose={() => setIsOnThisDayOpen(false)}
      />

      {/* Entity Deep-Dive Profile */}
      <EntityProfileSheet
        entityId={profileEntityId}
        isOpen={!!profileEntityId}
        onClose={() => setProfileEntityId(null)}
      />

      {/* Living Mind State & Alter-Ego Vectors */}
      <LivingMindPanel
        isOpen={isMindOpen}
        onClose={() => setIsMindOpen(false)}
        onOpenSimulator={() => {
          setIsMindOpen(false)
          setIsSimulatorOpen(true)
        }}
        onFocusEntity={handleFocusEntity}
        refreshToken={graphRefreshToken}
      />

      {/* Monte-Carlo Decision Simulator */}
      <DecisionSimulatorModal
        isOpen={isSimulatorOpen}
        onClose={() => setIsSimulatorOpen(false)}
      />

      {/* Morning Consciousness Briefing */}
      <MorningBriefingModal
        isOpen={isBriefingOpen}
        onClose={() => setIsBriefingOpen(false)}
        onOpenSimulator={() => setIsSimulatorOpen(true)}
      />

      {isAddMemoryOpen && (
        <AddMemorySheet
          isOpen={isAddMemoryOpen}
          initialText={captureInitialText}
          onClose={() => {
            setIsAddMemoryOpen(false)
            setCaptureInitialText('')
          }}
        />
      )}

      <MagicOnboardingModal
        isOpen={isMagicOnboardingOpen}
        onClose={() => setIsMagicOnboardingOpen(false)}
        onComplete={() => setGraphRefreshToken(prev => prev + 1)}
      />

      {isWebClipperOpen && (
        <div
          data-testid="web-clipper-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => setIsWebClipperOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[#0c0d18]/95 backdrop-blur-2xl border border-white/15 rounded-2xl p-3 shadow-[0_20px_60px_rgba(0,0,0,0.85)]"
            onClick={e => {
              e.stopPropagation()
              const target = e.target as HTMLElement | null
              if (target?.closest('[data-testid="web-clipper-view-brain"]')) {
                setIsWebClipperOpen(false)
              }
            }}
          >
            <div className="flex items-center justify-between px-1 pb-2">
              <span className="font-mono text-[11px] tracking-[0.18em] uppercase text-cyan-300/80">
                Web Clipper
              </span>
              <button
                type="button"
                onClick={() => setIsWebClipperOpen(false)}
                aria-label="Close Web Clipper"
                data-testid="web-clipper-modal-close"
                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-white/70 hover:text-white flex items-center justify-center text-xs transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>
            <WebClipperCard
              compact
              onClipSuccess={result => {
                window.dispatchEvent(
                  new CustomEvent('vb:graph-updated', {
                    detail: { createdEntities: result.createdEntities },
                  })
                )
              }}
              onViewInBrain={focusId => {
                if (focusId) {
                  setFocusRequest({ id: focusId, name: focusId, nonce: Date.now() })
                  setHighlightedEntities([focusId])
                }
                setIsWebClipperOpen(false)
              }}
            />
          </div>
        </div>
      )}

      <BrainDropzone disabled={isAnyOverlayOpen} />
      <FloatingAddButton />
      <Navigation />
    </main>
  )
}
