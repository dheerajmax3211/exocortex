'use client'

import React, { useState, useEffect } from 'react'

interface EntityEditModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (action: 'saved' | 'deleted') => void
  entity: {
    id: string
    name: string
    aliases: string[]
    summary: string
    type: string
  }
}

export default function EntityEditModal({ isOpen, onClose, onSuccess, entity }: EntityEditModalProps) {
  const [name, setName] = useState('')
  const [aliases, setAliases] = useState('')
  const [summary, setAbout] = useState('')
  const [type, setType] = useState('person')
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  useEffect(() => {
    if (entity && isOpen) {
      setName(entity.name)
      setAliases(entity.aliases?.join(', ') || '')
      setAbout(entity.summary || '')
      setType(entity.type || 'person')
      setShowDeleteConfirm(false)
    }
  }, [entity, isOpen])

  if (!isOpen) return null

  const handleSave = async () => {
    setIsSaving(true)
    try {
      const res = await fetch(`/api/entities/${entity.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          aliases: aliases.split(',').map(s => s.trim()).filter(Boolean),
          summary,
          type
        })
      })
      if (!res.ok) throw new Error('Failed to update entity')
      onSuccess?.('saved')
      onClose()
    } catch (err) {
      console.error(err)
      alert('Could not update entity')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/entities/${entity.id}`, {
        method: 'DELETE'
      })
      if (!res.ok) throw new Error('Failed to delete entity')
      onSuccess?.('deleted')
      onClose()
    } catch (err) {
      console.error(err)
      alert('Could not delete entity')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-paper animate-in fade-in duration-200">
      <div className="bg-field border border-ink/20 rounded-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-6 space-y-4">
          <h2 className="text-2xl font-serif text-ink">Edit</h2>
          
          <div className="space-y-4">
            <div>
              <label className="block text-base font-medium text-ink mb-1">Name</label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-ink/5 border border-ink/20 rounded-lg px-4 py-2 text-ink focus:outline-none focus:border-accent"
              />
            </div>
            
            <div>
              <label className="block text-base font-medium text-ink mb-1">Other names, with commas between them</label>
              <input
                type="text"
                value={aliases}
                onChange={e => setAliases(e.target.value)}
                className="w-full bg-ink/5 border border-ink/20 rounded-lg px-4 py-2 text-ink focus:outline-none focus:border-accent"
              />
            </div>
            
            <div>
              <label className="block text-base font-medium text-ink mb-1">Type</label>
              <select
                value={type}
                onChange={e => setType(e.target.value)}
                className="w-full bg-ink/5 border border-ink/20 rounded-lg px-4 py-2 text-ink focus:outline-none focus:border-accent appearance-none"
              >
                <option value="person">Person</option>
                <option value="place">Place</option>
                <option value="organization">Organization</option>
                <option value="event">Event</option>
                <option value="concept">Concept</option>
                <option value="movie">Movie</option>
                <option value="restaurant">Restaurant</option>
              </select>
            </div>
            
            <div>
              <label className="block text-base font-medium text-ink mb-1">About</label>
              <textarea
                value={summary}
                onChange={e => setAbout(e.target.value)}
                rows={3}
                className="w-full bg-ink/5 border border-ink/20 rounded-lg px-4 py-2 text-ink focus:outline-none focus:border-accent resize-none"
              />
            </div>
          </div>
        </div>
        
        <div className="p-4 bg-paper border-t border-ink/20 flex flex-wrap gap-2 justify-between">
          {!showDeleteConfirm ? (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="px-4 py-2 rounded-lg text-bad hover:bg-bad/10 transition-colors"
            >
              Delete
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={handleDelete}
                disabled={isDeleting}
                className="px-4 py-2 rounded-lg bg-bad/20 text-bad hover:bg-bad/30 transition-colors"
              >
                {isDeleting ? 'Deleting...' : 'Confirm'}
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 rounded-lg text-ink hover:bg-ink/5 transition-colors"
              >
                Cancel
              </button>
            </div>
          )}
          
          <div className="flex gap-2 ml-auto">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-ink hover:bg-ink/5 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="px-6 py-2 rounded-lg bg-accent text-paper hover:bg-accent transition-colors"
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
