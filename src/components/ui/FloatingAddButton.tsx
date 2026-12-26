'use client'

import { useState } from 'react'
import AddMemorySheet from '../add/AddMemorySheet'

export default function FloatingAddButton() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="fixed right-5 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] md:bottom-6 z-40 w-12 h-12 rounded-full bg-accent text-paper border border-accent/40 hover:scale-105 active:scale-95 transition-all flex items-center justify-center pointer-events-auto group"
        aria-label="Write a memory"
        title="Write a memory"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="group-hover:rotate-90 transition-transform duration-300">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>

      {isOpen && <AddMemorySheet isOpen={isOpen} onClose={() => setIsOpen(false)} />}
    </>
  )
}
