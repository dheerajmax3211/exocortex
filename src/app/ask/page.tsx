import AskChat from '@/components/ask/AskChat';
import Navigation from '@/components/ui/Navigation';

export const metadata = {
  title: 'Ask — Exocortex',
};

export default function AskPage() {
  return (
    <div className="flex flex-col h-screen bg-[#040507] text-[#f5f4f0] overflow-hidden pb-[84px] relative">
      {/* Subtle Obsidian Atmospheric Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 65% 45% at 50% 0%, rgba(125,211,252,0.07) 0%, rgba(4,5,7,0) 70%)',
        }}
      />
      <div className="flex-1 overflow-hidden relative z-10">
        <AskChat />
      </div>
      <Navigation />
    </div>
  );
}
