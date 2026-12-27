import React from 'react';
import { AudioWaveform, History, User, Shield } from 'lucide-react';

export default function MobileNav({ activeTab, onChange, isAdmin }) {
  const items = [
    { id: 'scanner', label: 'Scanner', icon: AudioWaveform },
    { id: 'history', label: 'Histórico', icon: History },
    ...(isAdmin ? [{ id: 'admin', label: 'Admin', icon: Shield }] : []),
    { id: 'profile', label: 'Perfil', icon: User },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/80 bg-[#070b11]/92 backdrop-blur-xl safe-bottom">
      <div className="max-w-lg mx-auto flex items-center justify-around px-2 pt-2">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-tour={`nav-${item.id}`}
              onClick={() => onChange(item.id)}
              className={`relative flex flex-1 flex-col items-center gap-1 py-1.5 rounded-2xl transition active:scale-95 ${
                active ? 'text-cyan-300' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {active && (
                <span className="absolute -top-2 h-0.5 w-8 rounded-full bg-cyan-400 shadow-[0_0_10px_#00f0ff]" />
              )}
              <Icon className={`h-5 w-5 transition ${active ? 'drop-shadow-[0_0_8px_rgba(0,240,255,0.65)]' : ''}`} />
              <span className="text-[10px] font-medium tracking-wide">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
