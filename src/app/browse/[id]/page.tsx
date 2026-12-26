import React from 'react'
import { cookies } from 'next/headers'
import Navigation from '@/components/ui/Navigation'
import { createClient } from '@/lib/supabase/server'
import * as db from '@/lib/db'
import EntityDetailClient from './EntityDetailClient'

export default async function EntityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const cookieStore = await cookies()
  const isLocalCookie = cookieStore.get('exocortex_mode')?.value === 'local'

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // In Local-First Offline Mode (or when signed out in local mode), hydrate directly from browser IndexedDB
  if (isLocalCookie || !user) {
    return (
      <main className="flex min-h-screen flex-col bg-[#0a0a0f] text-white p-4 pb-28">
        <EntityDetailClient
          localEntityId={id}
          entity={null}
          facts={[]}
          edges={[]}
          entries={[]}
        />
        <Navigation />
      </main>
    )
  }

  const entity = await db.getEntity(supabase, id)

  if (!entity) {
    // Allow client-side fallback in case the user clicked an on-device local entity ID while online
    return (
      <main className="flex min-h-screen flex-col bg-[#0a0a0f] text-white p-4 pb-28">
        <EntityDetailClient
          localEntityId={id}
          entity={null}
          facts={[]}
          edges={[]}
          entries={[]}
        />
        <Navigation />
      </main>
    )
  }

  // Fetch facts, edges, and entries
  const [facts, edges, entries] = await Promise.all([
    db.getFactsForEntity(supabase, id),
    db.getEdgesForEntity(supabase, id),
    db.getEntriesForEntity(supabase, id)
  ])

  return (
    <main className="flex min-h-screen flex-col bg-[#0a0a0f] text-white p-4 pb-28">
      <EntityDetailClient 
        entity={entity}
        facts={facts || []}
        edges={edges || []}
        entries={entries || []}
      />
      <Navigation />
    </main>
  )
}
