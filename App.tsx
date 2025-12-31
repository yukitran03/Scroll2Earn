import React from 'react';
import GameSandbox from './components/GameSandbox';

const App: React.FC = () => {
  return (
    <div className="flex min-h-screen flex-col bg-black text-white items-center justify-center font-sans">
      {/* HEADER – fake Scrolly feed tabs */}
      <header className="fixed top-0 z-50 flex w-full max-w-md items-center justify-center border-b border-white/10 bg-black/80 backdrop-blur-md py-3">
        <div className="flex items-center gap-2 rounded-full bg-white/5 px-2 py-1 text-[11px]">
          <button className="rounded-full bg-cyan-500 px-3 py-1 font-semibold text-white shadow-[0_0_10px_rgba(6,182,212,0.5)]">
            Winter Feed
          </button>
          <button className="rounded-full px-3 py-1 text-slate-400 hover:text-white transition-colors">
            Following
          </button>
          <button className="rounded-full px-3 py-1 text-slate-400 hover:text-white transition-colors">
            Live
          </button>
        </div>
      </header>

      {/* MAIN – central game area (phone frame) */}
      <main className="flex flex-1 w-full h-full items-center justify-center px-0 sm:px-4 py-16 sm:py-3">
        <div className="relative aspect-[9/16] w-full max-w-sm h-[85vh] sm:h-auto overflow-hidden sm:rounded-3xl border-x sm:border border-white/10 bg-slate-900 shadow-[0_0_40px_rgba(34,211,238,0.2)]">
          
          {/* The game lives INSIDE this phone frame */}
          <div className="flex h-full w-full flex-col items-center justify-start bg-sky-900">
            <GameSandbox />
          </div>
          
        </div>
      </main>

      {/* FOOTER – tiny version text */}
      <footer className="fixed bottom-0 z-50 flex h-5 w-full items-center justify-center border-t border-white/10 bg-black text-[9px] text-slate-500">
        <span>Snow Rush v1.1 • Scrolly Hackathon</span>
      </footer>
    </div>
  );
};

export default App;