'use client'

import React, { useState, useEffect } from 'react'
import Navigation from '@/components/ui/Navigation'
import Link from 'next/link'
import { detectNativeCapabilities, type NativeCapabilityReport } from '@/lib/native/os-ai-bridge'
import {
  checkAndDispatchOfflineNotifications,
  exportEncryptedExocortexArchive,
  getLocalBrowserStats,
  getLocalConsolidationAudit,
  getStorageMode,
  hydrateBrowserFromCloudVault,
  importEncryptedExocortexArchive,
  ingestPassiveMemoriesLocally,
  isLocalFirstMode,
  resetLocalBrowserBrain,
  setStorageMode,
  syncBrowserDeltasToCloud,
  type StorageMode,
} from '@/lib/local-runtime/local-brain-client'
import { generateRecoveryKey, type EncryptedExocortexArchive } from '@/lib/crypto/vault-crypto'
import {
  extractPhotoMemoryDraft,
  parseAppleHealthExport,
  parseIcsCalendarEvents,
} from '@/lib/importers/passive-importers'
import type { LocalStoreStats } from '@/lib/storage/memory-store'
import type { OfflineNotificationPlan } from '@/lib/native/local-notifications'

export default function SettingsPage() {
  const [speakAsMe, setSpeakAsMe] = useState(false)
  const [autoSave, setAutoSave] = useState(true)
  const [theme, setTheme] = useState('dark')
  const [storageMode, setStorageModeState] = useState<StorageMode>('cloud')
  const [browserStats, setBrowserStats] = useState<LocalStoreStats | null>(null)
  const [isHydratingBrowser, setIsHydratingBrowser] = useState(false)
  const [isPushingDeltas, setIsPushingDeltas] = useState(false)
  const [notificationPlan, setNotificationPlan] = useState<OfflineNotificationPlan | null>(null)
  const [vaultPassphrase, setVaultPassphrase] = useState('')
  const [generatedKey, setGeneratedKey] = useState<string | null>(null)
  const [cryptoBusy, setCryptoBusy] = useState(false)
  const [cryptoStatus, setCryptoStatus] = useState<string | null>(null)
  const [appleAiStatus, setAppleAiStatus] = useState<{ available: boolean; detail: string; osVersion: string } | null>(null)
  const [info, setInfo] = useState<any>(null)
  const [vaultStatus, setVaultStatus] = useState<any>(null)
  const [isSyncingVault, setIsSyncingVault] = useState(false)
  const [vaultMessage, setVaultMessage] = useState<string | null>(null)
  const [consolidationReport, setConsolidationReport] = useState<any>(null)
  const [isAuditingConsolidation, setIsAuditingConsolidation] = useState(false)
  const [isDeduplicating, setIsDeduplicating] = useState(false)
  const [nativeCaps, setNativeCaps] = useState<NativeCapabilityReport | null>(null)
  const [isReprocessing, setIsReprocessing] = useState(false)
  const [reprocessStatus, setReprocessStatus] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isDreaming, setIsDreaming] = useState(false)
  const [dreamStatus, setDreamStatus] = useState<string | null>(null)
  const [isTestingLlm, setIsTestingLlm] = useState(false)
  const [llmHealth, setLlmHealth] = useState<{ ok: boolean; status: string; message: string } | null>(null)
  const [showLlmForm, setShowLlmForm] = useState(false)
  const [cfgProvider, setCfgProvider] = useState('openai')
  const [cfgBaseUrl, setCfgBaseUrl] = useState('https://api.openai.com/v1')
  const [cfgModel, setCfgModel] = useState('gpt-4o-mini')
  const [cfgApiKey, setCfgApiKey] = useState('')
  const [isSavingLlm, setIsSavingLlm] = useState(false)
  const [showLabs, setShowLabs] = useState(false)
  const [billingInfo, setBillingInfo] = useState<{
    configured: boolean
    plan: 'free' | 'pro'
    status: string
    priceLabel: string
    hasStripeCustomer?: boolean
  } | null>(null)
  const [billingBusy, setBillingBusy] = useState(false)
  const [billingMessage, setBillingMessage] = useState<string | null>(null)
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('')
  const [isDeletingAccount, setIsDeletingAccount] = useState(false)
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null)

  useEffect(() => {
    setSpeakAsMe(localStorage.getItem('speakAsMe') === 'true')
    setAutoSave(localStorage.getItem('autoSave') !== 'false')
    setTheme(localStorage.getItem('theme') || 'dark')
    const mode = getStorageMode()
    setStorageModeState(mode)

    getLocalBrowserStats()
      .then(st => setBrowserStats(st))
      .catch(() => {})

    if (mode !== 'local') {
      fetch('/api/settings/info')
        .then(res => res.json())
        .then(data => setInfo(data))
        .catch(() => {})

      fetch('/api/local-vault')
        .then(res => (res.ok ? res.json() : null))
        .then(data => { if (data) setVaultStatus(data) })
        .catch(() => {})

      fetch('/api/billing/checkout')
        .then(res => (res.ok ? res.json() : null))
        .then(data => { if (data) setBillingInfo(data) })
        .catch(() => {})
    }

    detectNativeCapabilities()
      .then(caps => setNativeCaps(caps))
      .catch(() => {})

    if (mode !== 'local') {
      fetch('/api/native/apple-ai')
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (d) setAppleAiStatus(d) })
        .catch(() => {})
    }
  }, [])

  const handleEncryptedExport = async () => {
    if (vaultPassphrase.trim().length < 6) {
      setCryptoStatus('Enter a passphrase of at least 6 characters (or click Generate Recovery Key).')
      return
    }
    setCryptoBusy(true)
    setCryptoStatus(null)
    try {
      const archive = await exportEncryptedExocortexArchive(vaultPassphrase.trim())
      const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `exocortex-soul-archive-${new Date().toISOString().slice(0, 10)}.exocortex`
      a.click()
      URL.revokeObjectURL(url)
      setCryptoStatus(
        `Encrypted .exocortex downloaded (AES-256-GCM · ${archive.unencryptedStats.entries} entries, ${archive.unencryptedStats.entities} entities).`
      )
    } catch (err: any) {
      setCryptoStatus('Encryption failed: ' + (err?.message || 'Unknown error'))
    } finally {
      setCryptoBusy(false)
    }
  }

  const handleEncryptedRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (vaultPassphrase.trim().length < 6) {
      setCryptoStatus('Enter your vault passphrase first before selecting a .exocortex archive.')
      e.target.value = ''
      return
    }
    setCryptoBusy(true)
    setCryptoStatus(null)
    try {
      const parsed = JSON.parse(await file.text()) as EncryptedExocortexArchive
      const counts = await importEncryptedExocortexArchive(parsed, vaultPassphrase.trim())
      const st = await getLocalBrowserStats()
      setBrowserStats(st)
      setCryptoStatus(
        `Decrypted & restored ${counts.entries} entries, ${counts.entities} entities & ${counts.facts} facts into on-device vault.`
      )
    } catch (err: any) {
      setCryptoStatus(err?.message || 'Decryption failed — check passphrase.')
    } finally {
      setCryptoBusy(false)
      e.target.value = ''
    }
  }

  const handlePassiveDropUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    setCryptoBusy(true)
    setCryptoStatus(null)
    try {
      const items = []
      for (const f of files) {
        const lower = f.name.toLowerCase()
        if (lower.endsWith('.xml')) {
          const parsed = parseAppleHealthExport(await f.text())
          items.push(...parsed.memories)
        } else if (lower.endsWith('.ics')) {
          const parsed = parseIcsCalendarEvents(await f.text())
          items.push(...parsed.memories)
        } else if (f.type.startsWith('image/')) {
          items.push(await extractPhotoMemoryDraft(f))
        }
      }
      const res = await ingestPassiveMemoriesLocally(items)
      const st = await getLocalBrowserStats()
      setBrowserStats(st)
      setCryptoStatus(
        `Passive import wired ${res.imported} memories (${res.totalClaims} atomic claims, ${res.skippedDuplicates} duplicates skipped) directly into on-device brain.`
      )
    } catch (err: any) {
      setCryptoStatus('Passive import failed: ' + (err?.message || 'Unsupported file'))
    } finally {
      setCryptoBusy(false)
      e.target.value = ''
    }
  }

  const handleToggleStorageMode = async (next: StorageMode) => {
    setStorageMode(next)
    setStorageModeState(next)
    setVaultMessage(
      next === 'local'
        ? 'Switched to 100% Local-First Offline Mode — /, /ask, /today, /timeline & /browse now run directly off on-device IndexedDB with zero server calls.'
        : 'Switched back to Cloud Sync Mode (Supabase + local SQLite mirror).'
    )
    getLocalBrowserStats().then(setBrowserStats).catch(() => {})
  }

  const handleHydrateBrowserOffline = async () => {
    setIsHydratingBrowser(true)
    setVaultMessage(null)
    try {
      const counts = await hydrateBrowserFromCloudVault()
      const st = await getLocalBrowserStats()
      setBrowserStats(st)
      setVaultMessage(
        `Copied ${counts.entries} entries, ${counts.entities} entities & ${counts.facts} facts into on-device Browser IndexedDB for 100% offline use.`
      )
    } catch (err: any) {
      setVaultMessage('Hydrate failed: ' + (err?.message || 'Network error'))
    } finally {
      setIsHydratingBrowser(false)
    }
  }

  const handlePushBrowserDeltas = async () => {
    setIsPushingDeltas(true)
    setVaultMessage(null)
    try {
      const res = await syncBrowserDeltasToCloud()
      const st = await getLocalBrowserStats()
      setBrowserStats(st)
      setVaultMessage(
        res.failed > 0
          ? `Synced ${res.pushed} item(s), ${res.failed} failed and kept safely in queue (${res.remaining} pending).`
          : res.pushed > 0
            ? `Pushed ${res.pushed} offline delta(s) to cloud vault (${res.remaining} pending).`
            : 'No pending offline deltas to sync.'
      )
    } catch (err: any) {
      setVaultMessage('Delta sync failed: ' + (err?.message || 'Offline'))
    } finally {
      setIsPushingDeltas(false)
    }
  }

  const handleResetLocalDeviceVault = async () => {
    if (!window.confirm('Clear all memories stored in this browser\'s local IndexedDB vault and start completely fresh locally?')) {
      return
    }
    await resetLocalBrowserBrain()
    setStorageMode('local')
    setStorageModeState('local')
    const st = await getLocalBrowserStats()
    setBrowserStats(st)
    setVaultMessage('Local on-device vault wiped cleanly — switched to fresh 100% Local-First Offline Mode.')
  }

  const handleCheckOfflineNotifications = async (dispatchAlert = false) => {
    try {
      const { plan, dispatchedCount } = await checkAndDispatchOfflineNotifications({
        dispatchNativeOrWeb: dispatchAlert,
      })
      setNotificationPlan(plan)
      if (dispatchAlert) {
        setVaultMessage(
          dispatchedCount > 0
            ? `Dispatched ${dispatchedCount} offline memory notification(s) directly on this device.`
            : `Computed ${plan.notifications.length} offline nudge(s) (grant browser notification permission to display desktop banners).`
        )
      }
    } catch (err: any) {
      setVaultMessage('Notification check error: ' + (err?.message || 'Unknown'))
    }
  }

  const handleSyncVaultPull = async () => {
    setIsSyncingVault(true)
    setVaultMessage(null)
    try {
      const res = await fetch('/api/local-vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pull' }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        setVaultStatus({
          vaultPath: data.vaultPath,
          stats: data.stats,
          lastPullAt: data.lastPullAt,
        })
        setVaultMessage(
          `Synced ${data.pulled.entries} entries, ${data.pulled.entities} entities & ${data.pulled.facts} facts into on-device SQLite (${(data.stats.bytesOnDisk / 1024).toFixed(1)} KB).`
        )
      } else {
        setVaultMessage('Sync error: ' + (data.error || 'Unknown error'))
      }
    } catch (err: any) {
      setVaultMessage('Sync failed: ' + (err?.message || 'Network error'))
    } finally {
      setIsSyncingVault(false)
    }
  }

  const handlePortableVaultExport = async () => {
    setIsExporting(true)
    try {
      const res = await fetch('/api/local-vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'export' }),
      })
      if (res.ok) {
        const blob = await res.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `exocortex-portable-vault-${new Date().toISOString().slice(0, 10)}.json`
        a.click()
        window.URL.revokeObjectURL(url)
      }
    } finally {
      setIsExporting(false)
    }
  }

  const handleConsolidationDryRun = async () => {
    setIsAuditingConsolidation(true)
    try {
      if (isLocalFirstMode()) {
        const localAudit = await getLocalConsolidationAudit()
        setConsolidationReport(localAudit)
        return
      }
      const res = await fetch('/api/consolidate')
      const data = await res.json()
      if (res.ok && data.report) {
        setConsolidationReport(data)
      }
    } finally {
      setIsAuditingConsolidation(false)
    }
  }

  const handleConsolidationDedupe = async () => {
    const groups = consolidationReport?.report?.duplicateGroups || []
    const dupCount = consolidationReport?.report?.duplicateCount || 0
    if (dupCount === 0) return

    const previewLines = groups
      .slice(0, 5)
      .map((g: any, idx: number) => `${idx + 1}. [${g.canonicalDate}] "${g.snippet}" (${g.duplicateEntryIds.length} duplicate)`)
      .join('\n')

    const confirmed = window.confirm(
      `Soft-archive ${dupCount} duplicate note(s) across ${groups.length} group(s)?\n\n` +
        `Nothing is permanently deleted — you can restore archived notes anytime.\n\nPreview:\n${previewLines}`
    )
    if (!confirmed) return

    setIsDeduplicating(true)
    try {
      const res = await fetch('/api/consolidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dedupe', confirm: true }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setVaultMessage(
          `Soft-archived ${data.archivedEntries ?? data.removedEntries} duplicate note(s) across ${data.duplicateGroupsMerged} group(s). Click "Restore Archived" anytime to undo.`
        )
        await handleConsolidationDryRun()
      }
    } finally {
      setIsDeduplicating(false)
    }
  }

  const handleRestoreArchivedDuplicates = async () => {
    setIsDeduplicating(true)
    try {
      const res = await fetch('/api/consolidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore_archived' }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setVaultMessage(`Restored ${data.restoredEntries} archived note(s) back into your active vault.`)
        await handleConsolidationDryRun()
      }
    } finally {
      setIsDeduplicating(false)
    }
  }

  const handleTestLlm = async () => {
    setIsTestingLlm(true)
    setLlmHealth(null)
    try {
      const res = await fetch('/api/settings/llm-health')
      const data = await res.json()
      setLlmHealth(data)
    } catch (err: any) {
      setLlmHealth({ ok: false, status: 'error', message: err?.message || 'Connection test failed' })
    } finally {
      setIsTestingLlm(false)
    }
  }

  const applyLlmPreset = (preset: 'openai' | 'deepseek' | 'groq' | 'ollama') => {
    if (preset === 'openai') {
      setCfgProvider('openai')
      setCfgBaseUrl('https://api.openai.com/v1')
      setCfgModel('gpt-4o-mini')
    } else if (preset === 'deepseek') {
      setCfgProvider('openai')
      setCfgBaseUrl('https://api.deepseek.com')
      setCfgModel('deepseek-chat')
    } else if (preset === 'groq') {
      setCfgProvider('openai')
      setCfgBaseUrl('https://api.groq.com/openai/v1')
      setCfgModel('llama-3.3-70b-versatile')
    } else {
      setCfgProvider('ollama')
      setCfgBaseUrl('http://localhost:11434')
      setCfgModel('llama3.2')
    }
  }

  const handleSaveLlmConfig = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSavingLlm(true)
    setLlmHealth(null)
    try {
      const res = await fetch('/api/settings/llm-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: cfgProvider,
          baseUrl: cfgBaseUrl,
          model: cfgModel,
          apiKey: cfgApiKey,
        }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        setLlmHealth({ ok: true, status: 'connected', message: data.message })
        setShowLlmForm(false)
        setCfgApiKey('')
        fetch('/api/settings/info').then(r => r.json()).then(setInfo).catch(() => {})
      } else {
        setLlmHealth({ ok: false, status: 'error', message: data.error || 'Failed to verify key' })
      }
    } catch (err: any) {
      setLlmHealth({ ok: false, status: 'error', message: err?.message || 'Save failed' })
    } finally {
      setIsSavingLlm(false)
    }
  }

  const handleSpeakAsMeToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.checked
    setSpeakAsMe(val)
    localStorage.setItem('speakAsMe', String(val))
  }

  const handleAutoSaveToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.checked
    setAutoSave(val)
    localStorage.setItem('autoSave', String(val))
  }

  const handleThemeToggle = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value
    setTheme(val)
    localStorage.setItem('theme', val)
    if (val === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }

  const handleExport = async () => {
    setIsExporting(true)
    try {
      const res = await fetch('/api/export')
      if (res.ok) {
        const blob = await res.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `virtual_brain_backup_${new Date().toISOString().split('T')[0]}.json`
        a.click()
        window.URL.revokeObjectURL(url)
      } else {
        alert('Export failed')
      }
    } catch (err) {
      console.error(err)
      alert('Error exporting data')
    } finally {
      setIsExporting(false)
    }
  }

  const handleObsidianExport = async () => {
    setIsExporting(true)
    try {
      const res = await fetch('/api/export?format=obsidian')
      if (res.ok) {
        const blob = await res.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `VirtualBrain-Obsidian-Vault.zip`
        a.click()
        window.URL.revokeObjectURL(url)
      } else {
        alert('Export failed')
      }
    } catch (err) {
      console.error(err)
      alert('Error exporting vault')
    } finally {
      setIsExporting(false)
    }
  }
  
  const handleReprocess = async () => {
    setIsReprocessing(true)
    setReprocessStatus('Reprocessing all committed entries into your knowledge graph...')
    try {
      const res = await fetch('/api/reprocess', { 
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'all' })
      })
      const data = await res.json()
      if (data.success) {
        setReprocessStatus(data.message || `Reprocessed ${data.reprocessed} entries successfully.`)
      } else {
        setReprocessStatus('Failed: ' + (data.error || 'Unknown error'))
      }
    } catch (err: any) {
      console.error(err)
      setReprocessStatus('Reprocessing error: ' + err.message)
    } finally {
      setIsReprocessing(false)
    }
  }

  const handleDream = async () => {
    setIsDreaming(true)
    setDreamStatus('Replaying memories during REM dream sleep...')
    try {
      const res = await fetch('/api/dream', { method: 'POST' })
      const data = await res.json()
      if (data.success && data.dream) {
        setDreamStatus(`✨ ${data.dream.title}: ${data.dream.insight}`)
      } else {
        setDreamStatus(data.message || 'Dream consolidation complete.')
      }
    } catch (e: any) {
      setDreamStatus('Dream failed: ' + e.message)
    } finally {
      setIsDreaming(false)
    }
  }

  const handleSignOut = async () => {
    try {
      await fetch('/auth/signout', { method: 'POST' })
    } finally {
      window.location.href = '/auth/login'
    }
  }

  const handleUpgradeBilling = async () => {
    setBillingBusy(true)
    setBillingMessage(null)
    try {
      const res = await fetch('/api/billing/checkout', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.url) {
        window.location.href = data.url
        return
      }
      setBillingMessage(data.error || 'Stripe checkout is not yet configured on this server.')
    } catch (err: any) {
      setBillingMessage(err?.message || 'Unable to start checkout.')
    } finally {
      setBillingBusy(false)
    }
  }

  const handleOpenBillingPortal = async () => {
    setBillingBusy(true)
    setBillingMessage(null)
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.url) {
        window.location.href = data.url
        return
      }
      setBillingMessage(data.error || 'Billing portal is unavailable.')
    } catch (err: any) {
      setBillingMessage(err?.message || 'Unable to open Stripe billing portal.')
    } finally {
      setBillingBusy(false)
    }
  }

  const handleDeleteAccountPermanently = async () => {
    if (deleteConfirmInput.trim() !== 'DELETE_MY_ACCOUNT') {
      setDeleteAccountError('Type DELETE_MY_ACCOUNT exactly to confirm permanent deletion.')
      return
    }
    setIsDeletingAccount(true)
    setDeleteAccountError(null)
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE_MY_ACCOUNT' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.deleted) {
        setDeleteAccountError(data.error || `Deletion failed (HTTP ${res.status})`)
        return
      }
      await resetLocalBrowserBrain().catch(() => {})
      window.location.href = '/welcome'
    } catch (err: any) {
      setDeleteAccountError(err?.message || 'Account deletion failed.')
    } finally {
      setIsDeletingAccount(false)
    }
  }

  return (
    <main className="flex min-h-screen flex-col bg-[#0a0a0f] text-white p-4 pb-32 overflow-y-auto">
      <div className="max-w-xl mx-auto w-full">
        <div className="flex items-center justify-between gap-3 mb-6">
          <h1 className="text-3xl font-serif font-bold text-white">Settings</h1>
          <Link
            href="/brief"
            className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-xs font-mono text-cyan-200"
          >
            Pre-Call Briefs &rarr;
          </Link>
        </div>

        <div className="space-y-6">
          {/* Plan & Billing */}
          <section className="bg-[#12121c] border border-cyan-500/25 rounded-2xl p-6 shadow-lg space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-semibold">
                Plan &amp; Billing
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-white/10 text-white border border-white/15 uppercase">
                {storageMode === 'local'
                  ? 'Free Local Vault'
                  : billingInfo?.plan === 'pro'
                    ? 'Pro Active'
                    : 'Free Tier'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <div className="text-white font-medium">
                  {billingInfo?.plan === 'pro'
                    ? 'Exocortex Pro · Cloud Sync Active'
                    : 'Exocortex Pro ($29/mo)'}
                </div>
                <p className="text-xs text-white/55 mt-0.5">
                  Multi-device cloud sync, unlimited Pre-Call Briefs, Obsidian export &amp; priority recall. Local-First mode is always free.
                </p>
              </div>
              {storageMode !== 'local' && billingInfo?.hasStripeCustomer && (
                <button
                  type="button"
                  onClick={handleOpenBillingPortal}
                  disabled={billingBusy}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-mono text-xs transition-colors disabled:opacity-50"
                >
                  Manage / Cancel Subscription
                </button>
              )}
              {storageMode !== 'local' && billingInfo?.plan !== 'pro' && (
                <button
                  type="button"
                  onClick={handleUpgradeBilling}
                  disabled={billingBusy}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black font-semibold text-xs transition-colors disabled:opacity-50"
                >
                  {billingBusy
                    ? 'Opening Checkout…'
                    : billingInfo?.configured
                      ? 'Upgrade to Pro'
                      : 'Stripe Billing Ready'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-white/60 pt-2 border-t border-white/8">
              <div>• Free Local Vault: Unlimited notes &amp; briefs ($0)</div>
              <div>• Free Cloud Trial: Up to 50 cloud notes</div>
              <div>• Pro ($29/mo): Unlimited cloud + Google Calendar</div>
              <div>• Pro ($29/mo): Automated Pre-Call Email Briefs</div>
            </div>

            {billingMessage && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs font-mono text-amber-200">
                {billingMessage}
              </div>
            )}
          </section>

          {/* Collapsible Labs & Advanced Tools (keeps core settings focused) */}
          <section className="bg-[#12121c] border border-white/10 rounded-2xl p-6 shadow-lg space-y-4">
            <button
              type="button"
              onClick={() => setShowLabs((v) => !v)}
              className="w-full flex items-center justify-between text-left"
              aria-expanded={showLabs}
            >
              <div>
                <h2 className="text-xs font-mono uppercase tracking-wider text-indigo-400 font-semibold">
                  Labs &amp; Advanced Tools
                </h2>
                <p className="text-xs text-white/50 mt-0.5">
                  3D Map tools, ChatGPT archive importer, Quiz, Backfill &amp; experimental desktop MLX trainer
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono text-white/70">
                {showLabs ? 'Hide' : 'Expand'}
              </span>
            </button>

            {showLabs && (
              <div className="space-y-4 pt-3 border-t border-white/10">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Link
                    href="/explore"
                    className="p-3.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/25 transition-colors flex flex-col justify-between"
                  >
                    <div className="text-sm font-medium text-white">3D Memory Map</div>
                    <div className="text-[11px] text-white/55 mt-1">Interactive 3D graph explorer</div>
                  </Link>

                  <Link
                    href="/today"
                    className="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex flex-col justify-between"
                  >
                    <div className="text-sm font-medium text-white">Daily Brief (/today)</div>
                    <div className="text-[11px] text-white/55 mt-1">Upcoming plans &amp; echoes</div>
                  </Link>

                  <Link
                    href="/browse"
                    className="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex flex-col justify-between"
                  >
                    <div className="text-sm font-medium text-white">Browse Entities</div>
                    <div className="text-[11px] text-white/55 mt-1">Directory of people &amp; orgs</div>
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Link
                    href="/neocortex"
                    className="p-4 rounded-xl bg-gradient-to-br from-violet-500/15 via-cyan-500/10 to-transparent hover:from-violet-500/25 hover:via-cyan-500/15 border border-violet-400/35 transition-all flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-white">Local MLX Fine-Tuning</div>
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        DESKTOP LAB
                      </span>
                    </div>
                    <div className="text-[11px] text-white/60 mt-1">
                      Train per-user local .safetensors adapters on Apple Silicon
                    </div>
                  </Link>

                  <Link
                    href="/bootstrap"
                    className="p-4 rounded-xl bg-gradient-to-br from-cyan-500/15 via-indigo-500/10 to-transparent hover:from-cyan-500/25 hover:via-indigo-500/15 border border-cyan-400/35 transition-all flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-white">ChatGPT / Claude Import</div>
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-cyan-500/20 text-cyan-200 border border-cyan-500/30">
                        ARCHIVE
                      </span>
                    </div>
                    <div className="text-[11px] text-white/60 mt-1">
                      Import ChatGPT or Claude exports with secret redaction
                    </div>
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Link 
                    href="/import"
                    className="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors flex flex-col justify-between"
                  >
                    <div className="text-sm font-medium text-white">Bulk Import</div>
                    <div className="text-[11px] text-white/50 mt-1">Markdown &amp; pasted lists</div>
                  </Link>

                  <Link 
                    href="/backfill"
                    className="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors flex flex-col justify-between"
                  >
                    <div className="text-sm font-medium text-white">Backfill Prompts</div>
                    <div className="text-[11px] text-white/50 mt-1">Guided past-period notes</div>
                  </Link>

                  <Link 
                    href="/quiz"
                    className="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors flex flex-col justify-between"
                  >
                    <div className="text-sm font-medium text-white">Recall Quiz</div>
                    <div className="text-[11px] text-white/50 mt-1">Spaced-repetition review</div>
                  </Link>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <button
                    onClick={handleReprocess}
                    disabled={isReprocessing}
                    className="w-full flex items-center justify-between p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors"
                  >
                    <div>
                      <div className="text-white font-medium text-xs text-left">Reprocess Graph Entities</div>
                      <div className="text-[11px] text-white/50 text-left mt-0.5">Rebuild links from raw entries</div>
                    </div>
                    <span className="text-xs font-mono text-indigo-400">{isReprocessing ? 'Processing...' : 'Run'}</span>
                  </button>
                  {reprocessStatus && (
                    <div className="p-3 bg-white/5 border border-white/10 rounded-xl text-xs text-white/80 font-mono">
                      {reprocessStatus}
                    </div>
                  )}

                  <button
                    onClick={handleDream}
                    disabled={isDreaming}
                    className="w-full flex items-center justify-between p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors"
                  >
                    <div>
                      <div className="text-white font-medium text-xs text-left">Run Cross-Period Pattern Synthesis</div>
                      <div className="text-[11px] text-white/50 text-left mt-0.5">Experimental theme summary across entries</div>
                    </div>
                    <span className="text-xs font-mono text-indigo-400">{isDreaming ? 'Running...' : 'Run'}</span>
                  </button>
                  {dreamStatus && (
                    <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-xs text-indigo-200 font-mono">
                      {dreamStatus}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Model & System Info */}
          <section className="bg-[#12121c] border border-white/10 rounded-2xl p-6 shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-mono uppercase tracking-wider text-white/60 font-semibold">
                LLM & Neural Engine
              </h2>
              {info?.isLocal && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  100% Offline / Local
                </span>
              )}
            </div>
            {info ? (
              <div className="space-y-3 text-xs font-mono">
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-white/50">Provider</span>
                  <span className="text-indigo-400 font-bold uppercase">{info.provider}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-white/50">Model</span>
                  <span className="text-white">{info.model}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-white/50">Endpoint</span>
                  <span className="text-white/70 truncate max-w-[220px]">{info.baseUrl}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-white/50">Timezone</span>
                  <span className="text-white">{info.timezone}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-white/50">Backup Target</span>
                  <span className="text-white truncate max-w-[200px]">{info.backupRepo}</span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestLlm}
                      disabled={isTestingLlm}
                      className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 font-mono text-xs transition-colors disabled:opacity-50"
                    >
                      {isTestingLlm ? 'Testing...' : 'Test Connection'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLlmForm(v => !v)}
                      className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/80 font-mono text-xs transition-colors"
                    >
                      {showLlmForm ? 'Hide Setup' : 'Configure API Key'}
                    </button>
                  </div>
                  {llmHealth && (
                    <span className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border ${
                      llmHealth.ok
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}>
                      {llmHealth.ok ? '● ' : '⚠ '}
                      {llmHealth.message}
                    </span>
                  )}
                </div>

                {showLlmForm && (
                  <form onSubmit={handleSaveLlmConfig} className="mt-4 p-4 rounded-xl bg-black/40 border border-white/10 space-y-3 font-sans">
                    <div className="flex flex-wrap gap-1.5">
                      {(['openai', 'deepseek', 'groq', 'ollama'] as const).map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => applyLlmPreset(p)}
                          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] font-mono uppercase text-white/80"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={cfgBaseUrl}
                        onChange={e => setCfgBaseUrl(e.target.value)}
                        placeholder="Base URL (e.g. https://api.openai.com/v1)"
                        className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-mono"
                      />
                      <input
                        type="text"
                        value={cfgModel}
                        onChange={e => setCfgModel(e.target.value)}
                        placeholder="Model (e.g. gpt-4o-mini)"
                        className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-mono"
                      />
                    </div>
                    {cfgProvider !== 'ollama' && (
                      <input
                        type="password"
                        value={cfgApiKey}
                        onChange={e => setCfgApiKey(e.target.value)}
                        placeholder="Paste API Key (tested live before saving)"
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-mono"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={isSavingLlm}
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono disabled:opacity-50"
                    >
                      {isSavingLlm ? 'Verifying & Saving...' : 'Verify & Save AI Provider'}
                    </button>
                  </form>
                )}

                <div className="mt-4 p-3 rounded-xl bg-white/5 border border-white/5 text-[11px] text-white/60 font-sans">
                  💡 <span className="font-semibold text-white/80">Works Cloud or Local:</span> Configure <code className="text-indigo-300 font-mono">LLM_PROVIDER</code> (<code className="text-indigo-300 font-mono">openai</code>, <code className="text-indigo-300 font-mono">commandcode</code>, or <code className="text-indigo-300 font-mono">ollama</code>) in your host env vars or <code className="text-indigo-300 font-mono">.env.local</code>.
                </div>
              </div>
            ) : (
              <div className="h-20 animate-pulse bg-white/5 rounded-lg" />
            )}
          </section>

          {/* Local-First SQLite Vault & Neuro-Symbolic Hygiene */}
          <section className="bg-[#12121c] border border-cyan-500/20 rounded-2xl p-6 shadow-lg space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-semibold">
                Local-First Brain Engine &amp; Offline Vault
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {storageMode === 'local' ? '● 100% LOCAL OFFLINE' : 'CLOUD + LOCAL MIRROR'}
              </span>
            </div>

            {/* Primary Storage Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-black/40 border border-white/10">
              <button
                type="button"
                onClick={() => handleToggleStorageMode('local')}
                className={`py-2 px-3 rounded-lg text-xs font-mono transition-all ${
                  storageMode === 'local'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                100% Local-First (Zero Server)
              </button>
              <button
                type="button"
                onClick={() => handleToggleStorageMode('cloud')}
                className={`py-2 px-3 rounded-lg text-xs font-mono transition-all ${
                  storageMode === 'cloud'
                    ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                Cloud Sync (Supabase)
              </button>
            </div>

            {/* On-Device Browser IndexedDB Stats */}
            {browserStats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
                <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20 p-2.5">
                  <div className="text-base text-white">{browserStats.entries}</div>
                  <div className="text-[10px] text-white/50">On-Device Entries</div>
                </div>
                <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20 p-2.5">
                  <div className="text-base text-white">{browserStats.entities}</div>
                  <div className="text-[10px] text-white/50">Local Nodes</div>
                </div>
                <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20 p-2.5">
                  <div className="text-base text-amber-300">{browserStats.pendingSync}</div>
                  <div className="text-[10px] text-white/50">Pending Sync</div>
                </div>
                <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20 p-2.5">
                  <div className="text-base text-emerald-300">
                    {(browserStats.bytesOnDisk / 1024).toFixed(0)} KB
                  </div>
                  <div className="text-[10px] text-white/50">Device Vault</div>
                </div>
              </div>
            )}

            {vaultStatus?.stats && storageMode !== 'local' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
                <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                  <div className="text-base text-white">{vaultStatus.stats.entries}</div>
                  <div className="text-[10px] text-white/45">SQLite Entries</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                  <div className="text-base text-white">{vaultStatus.stats.entities}</div>
                  <div className="text-[10px] text-white/45">SQLite Entities</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                  <div className="text-base text-white">{vaultStatus.stats.embeddings}</div>
                  <div className="text-[10px] text-white/45">Local Vectors</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                  <div className="text-base text-cyan-300">
                    {vaultStatus.stats.bytesOnDisk > 0
                      ? `${(vaultStatus.stats.bytesOnDisk / 1024).toFixed(0)} KB`
                      : '0 KB'}
                  </div>
                  <div className="text-[10px] text-white/45">SQLite Disk Size</div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {storageMode !== 'local' && (
                <>
                  <button
                    type="button"
                    onClick={handleHydrateBrowserOffline}
                    disabled={isHydratingBrowser}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 font-mono text-xs transition-colors disabled:opacity-50"
                  >
                    {isHydratingBrowser ? 'Copying Offline…' : 'Take Brain Offline (Copy to Device)'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSyncVaultPull}
                    disabled={isSyncingVault}
                    className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 font-mono text-xs transition-colors disabled:opacity-50"
                  >
                    {isSyncingVault ? 'Syncing SQLite…' : 'Sync to Local SQLite'}
                  </button>
                  <button
                    type="button"
                    onClick={handlePushBrowserDeltas}
                    disabled={isPushingDeltas}
                    className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/85 font-mono text-xs transition-colors disabled:opacity-50"
                  >
                    {isPushingDeltas ? 'Pushing Deltas…' : 'Push Offline Deltas → Cloud'}
                  </button>
                  <button
                    type="button"
                    onClick={handlePortableVaultExport}
                    disabled={isExporting}
                    className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/85 font-mono text-xs transition-colors disabled:opacity-50"
                  >
                    Export Portable Snapshot
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleConsolidationDryRun}
                disabled={isAuditingConsolidation}
                className="px-3.5 py-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/30 text-violet-200 font-mono text-xs transition-colors disabled:opacity-50"
              >
                {isAuditingConsolidation ? 'Auditing…' : 'Audit Duplicates & Episodes'}
              </button>
              <button
                type="button"
                onClick={() => handleCheckOfflineNotifications(true)}
                className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 font-mono text-xs transition-colors"
              >
                Check Offline Nudges
              </button>
              <button
                type="button"
                onClick={handleResetLocalDeviceVault}
                className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-rose-300 font-mono text-xs transition-colors"
              >
                Reset Local Device Vault
              </button>
            </div>

            {notificationPlan && (
              <div className="p-3.5 rounded-xl bg-amber-500/[0.06] border border-amber-400/20 space-y-2 text-xs">
                <div className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  Offline Living Brain Nudges ({notificationPlan.notifications.length} computed locally)
                </div>
                {notificationPlan.notifications.length === 0 ? (
                  <p className="text-white/55 text-[11px]">
                    No pending anniversaries, open promises, or habit drifts detected in your on-device vault right now.
                  </p>
                ) : (
                  notificationPlan.notifications.slice(0, 4).map((n) => (
                    <div key={n.id} className="border-t border-white/5 pt-1.5">
                      <div className="font-medium text-white/90 text-[11px]">{n.title}</div>
                      <div className="text-white/60 text-[11px]">{n.body}</div>
                    </div>
                  ))
                )}
              </div>
            )}

            {vaultMessage && (
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-400/25 text-xs font-mono text-cyan-200">
                ✓ {vaultMessage}
              </div>
            )}

            {consolidationReport?.report && (
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-white/80">
                    {consolidationReport.report.totalRawEntries} entries →{' '}
                    <strong className="text-cyan-300">
                      {consolidationReport.report.uniqueCanonicalEntries}
                    </strong>{' '}
                    canonical ·{' '}
                    <strong className="text-violet-300">
                      {(consolidationReport.report.episodes || []).length}
                    </strong>{' '}
                    multi-day episodes ·{' '}
                    <strong className="text-emerald-300">
                      {consolidationReport.report.claimsCount}
                    </strong>{' '}
                    atomic claims
                  </span>
                  <div className="flex items-center gap-2">
                    {consolidationReport.report.duplicateCount > 0 && !isLocalFirstMode() && (
                      <button
                        type="button"
                        onClick={handleConsolidationDedupe}
                        disabled={isDeduplicating}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-200 text-[10px] font-mono disabled:opacity-50"
                      >
                        {isDeduplicating
                          ? 'Archiving…'
                          : `Archive ${consolidationReport.report.duplicateCount} Duplicate(s)`}
                      </button>
                    )}
                    {Number(consolidationReport.archivedCount || 0) > 0 && (
                      <button
                        type="button"
                        onClick={handleRestoreArchivedDuplicates}
                        disabled={isDeduplicating}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-[10px] font-mono disabled:opacity-50"
                      >
                        Undo · Restore {consolidationReport.archivedCount} Archived
                      </button>
                    )}
                  </div>
                </div>
                {(consolidationReport.report.episodes || []).slice(0, 3).map((ep: any) => (
                  <div
                    key={ep.id}
                    className="flex items-center justify-between text-[11px] text-white/65 border-t border-white/5 pt-1.5"
                  >
                    <span className="truncate font-medium text-white/85">{ep.title}</span>
                    <span className="font-mono text-cyan-300/80 shrink-0 ml-2">
                      {ep.startDate} → {ep.endDate} ({ep.dayCount}d)
                    </span>
                  </div>
                ))}
              </div>
            )}

            {nativeCaps && (
              <div className="pt-2 border-t border-white/8 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono text-white/55">
                <div>
                  <span className="block text-white/35 uppercase">Platform</span>
                  <span className="text-white/85">{nativeCaps.platform}</span>
                </div>
                <div>
                  <span className="block text-white/35 uppercase">OS-AI Bridge</span>
                  <span className="text-emerald-300">
                    {appleAiStatus?.available ? 'apple_foundation_models' : nativeCaps.osAiBackend}
                  </span>
                </div>
                <div>
                  <span className="block text-white/35 uppercase">Local Engine</span>
                  <span className="text-white/85">{nativeCaps.sqliteBackend}</span>
                </div>
                <div>
                  <span className="block text-white/35 uppercase">App Footprint</span>
                  <span className="text-cyan-300">~{nativeCaps.estimatedAppSizeMb} MB (&lt;45 MB)</span>
                </div>
              </div>
            )}
          </section>

          {/* Zero-Knowledge .exocortex Vault & Passive Life Importers */}
          <section className="bg-[#12121c] border border-violet-500/25 rounded-2xl p-6 shadow-lg space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-xs font-mono uppercase tracking-wider text-violet-300 font-semibold">
                Zero-Knowledge Vault (.exocortex) &amp; Passive Life Importers
              </h2>
              <Link
                href="/?onboarding=1"
                className="px-2.5 py-1 rounded-full text-[10px] font-mono bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/35 transition-colors"
              >
                ✦ 60-Second Guided Setup
              </Link>
            </div>

            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="password"
                  value={vaultPassphrase}
                  onChange={e => setVaultPassphrase(e.target.value)}
                  placeholder="AES-256-GCM passphrase (never leaves device)"
                  className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const k = generateRecoveryKey()
                    setGeneratedKey(k)
                    setVaultPassphrase(k)
                  }}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-mono text-cyan-200 shrink-0"
                >
                  Generate Key
                </button>
              </div>

              {generatedKey && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11px] font-mono text-amber-200 break-all">
                  Recovery Key: <strong>{generatedKey}</strong>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleEncryptedExport}
                  disabled={cryptoBusy}
                  className="px-3.5 py-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/35 text-violet-200 font-mono text-xs disabled:opacity-50"
                >
                  Export Encrypted .exocortex
                </button>
                <label className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white/85 font-mono text-xs cursor-pointer">
                  Restore .exocortex
                  <input
                    type="file"
                    accept=".exocortex,.json"
                    onChange={handleEncryptedRestore}
                    className="hidden"
                  />
                </label>
                <label className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 font-mono text-xs cursor-pointer">
                  Import Apple Health / .ics / Photos
                  <input
                    type="file"
                    accept=".xml,.ics,image/*"
                    multiple
                    onChange={handlePassiveDropUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {cryptoStatus && (
                <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-400/25 text-xs font-mono text-violet-200">
                  ✓ {cryptoStatus}
                </div>
              )}
            </div>
          </section>

          {/* Preferences */}
          <section className="bg-[#12121c] border border-white/10 rounded-2xl p-6 shadow-lg">
            <h2 className="text-xs font-mono uppercase tracking-wider text-white/60 font-semibold mb-6">
              Preferences
            </h2>
            
            <div className="flex items-center justify-between mb-6">
              <div>
                <div className="text-white font-medium text-sm">Speak-as-me Mode</div>
                <div className="text-xs text-white/50 mt-0.5">Render Ask answers in 1st person (&quot;I visited...&quot;)</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" className="sr-only peer" checked={speakAsMe} onChange={handleSpeakAsMeToggle} />
                <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>

            <div className="flex items-center justify-between mb-6">
              <div>
                <div className="text-white font-medium text-sm">Auto-save Confident Memories</div>
                <div className="text-xs text-white/50 mt-0.5">Skip review sheet when there are no ambiguities or questions</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" className="sr-only peer" checked={autoSave} onChange={handleAutoSaveToggle} />
                <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-white font-medium text-sm">Theme</div>
                <div className="text-xs text-white/50 mt-0.5">Application color scheme</div>
              </div>
              <select 
                value={theme} 
                onChange={handleThemeToggle} 
                className="bg-white/5 border border-white/10 rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </select>
            </div>
          </section>

          {/* Data Management */}
          <section className="bg-[#12121c] border border-white/10 rounded-2xl p-6 shadow-lg">
            <h2 className="text-xs font-mono uppercase tracking-wider text-white/60 font-semibold mb-4">
              Data Management & Backup
            </h2>
            
            <div className="space-y-3">
              <button 
                onClick={handleObsidianExport} 
                disabled={isExporting}
                className="w-full flex items-center justify-between p-4 rounded-xl bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 transition-colors"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center text-purple-400">
                    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
                    </svg>
                  </div>
                  <div>
                    <div className="text-white font-medium text-sm text-left flex items-center gap-2">
                      Export as Obsidian Vault (.zip)
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-purple-500/20 text-purple-300 font-mono">NEW</span>
                    </div>
                    <div className="text-xs text-white/50 text-left mt-0.5">Interconnected markdown files with frontmatter</div>
                  </div>
                </div>
                <span className="text-xs font-mono text-purple-400">{isExporting ? 'Exporting...' : 'Download'}</span>
              </button>

              <button 
                onClick={handleExport} 
                disabled={isExporting}
                className="w-full flex items-center justify-between p-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors"
              >
                <div>
                  <div className="text-white font-medium text-sm text-left">Export All Data</div>
                  <div className="text-xs text-white/50 text-left mt-0.5">JSON archive + Markdown summary</div>
                </div>
                <span className="text-xs font-mono text-indigo-400">{isExporting ? 'Exporting...' : 'Download'}</span>
              </button>
            </div>
          </section>

          {/* Account & Danger Zone */}
          <section className="bg-[#12121c] border border-white/10 rounded-2xl p-6 shadow-lg space-y-5">
            <h2 className="text-xs font-mono uppercase tracking-wider text-white/60 font-semibold">
              Account &amp; Legal
            </h2>

            <button 
              onClick={handleSignOut} 
              className="w-full py-3 rounded-xl bg-white/8 hover:bg-white/15 text-white font-medium transition-colors border border-white/15 text-sm"
            >
              Sign Out
            </button>

            {storageMode !== 'local' && (
              <div className="rounded-xl bg-rose-500/[0.06] border border-rose-500/25 p-4 space-y-3">
                <div>
                  <h3 className="text-xs font-mono uppercase tracking-wider text-rose-300 font-semibold">
                    Danger Zone · Delete Account &amp; All Data
                  </h3>
                  <p className="text-xs text-white/60 mt-1">
                    Automatically cancels any active Stripe subscription and permanently deletes your cloud entries, entities, facts, edges, calendar tokens, local mirrors, and authentication account. Export your JSON or Obsidian vault above first — this cannot be undone.
                  </p>
                </div>
                <input
                  type="text"
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder="Type DELETE_MY_ACCOUNT to confirm"
                  className="w-full rounded-xl bg-black/50 border border-rose-500/30 px-3 py-2 text-xs font-mono text-white placeholder:text-white/30"
                />
                {deleteAccountError && (
                  <p className="text-xs font-mono text-rose-300">{deleteAccountError}</p>
                )}
                <button
                  type="button"
                  onClick={handleDeleteAccountPermanently}
                  disabled={isDeletingAccount || deleteConfirmInput.trim() !== 'DELETE_MY_ACCOUNT'}
                  className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-colors disabled:opacity-40"
                >
                  {isDeletingAccount ? 'Deleting Permanently…' : 'Permanently Delete My Account & All Data'}
                </button>
              </div>
            )}

            <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-white/45">
              <span>Exocortex Web + PWA</span>
              <div className="flex items-center gap-4">
                <Link href="/welcome" className="hover:text-white">Overview</Link>
                <Link href="/privacy" className="hover:text-white">Privacy</Link>
                <Link href="/terms" className="hover:text-white">Terms</Link>
              </div>
            </div>
          </section>
        </div>
      </div>

      <Navigation />
    </main>
  )
}
