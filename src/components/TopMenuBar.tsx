import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

export interface TopMenuAction {
  label: string;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  separatorBefore?: boolean;
  onClick: () => void;
}

export interface TopMenuGroup {
  id: 'tep' | 'chinh_sua' | 'ranh' | 'hien_thi';
  label: string;
  items: TopMenuAction[];
}

interface TopMenuBarProps {
  groups: TopMenuGroup[];
  autoSaveText?: string;
}

export const TopMenuBar: React.FC<TopMenuBarProps> = ({
  groups,
  autoSaveText = 'Tự động lưu cục bộ',
}) => {
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openGroupId) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenGroupId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenGroupId(null);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openGroupId]);

  return (
    <div
      ref={barRef}
      className="hidden lg:flex h-7 shrink-0 items-center justify-between px-3 border-b border-[#232834] bg-[#0F1218] text-xs select-none relative z-40"
    >
      <div className="flex items-center gap-0.5">
        {groups.map((group) => {
          const isOpen = openGroupId === group.id;
          return (
            <div key={group.id} className="relative">
              <button
                type="button"
                onClick={() => setOpenGroupId(isOpen ? null : group.id)}
                onMouseEnter={() => {
                  if (openGroupId) setOpenGroupId(group.id);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  isOpen
                    ? 'bg-[#B91C1C]/35 text-[#FFCD00] border border-[#DA251D]/45'
                    : 'text-slate-300 hover:bg-[#191E2A] hover:text-[#FFCD00]'
                }`}
              >
                {group.label}
              </button>

              {isOpen && (
                <div className="absolute left-0 top-full mt-0.5 min-w-[235px] rounded-lg border border-[#2C3344] bg-[#161A24] py-1 shadow-2xl z-50">
                  {group.items.map((item, idx) => (
                    <React.Fragment key={`${item.label}_${idx}`}>
                      {item.separatorBefore && (
                        <div className="my-1 border-t border-[#232938]" />
                      )}
                      <button
                        type="button"
                        disabled={item.disabled}
                        onClick={() => {
                          if (item.disabled) return;
                          item.onClick();
                          setOpenGroupId(null);
                        }}
                        className={`w-full px-3 py-1.5 flex items-center justify-between gap-4 text-left text-xs transition-colors disabled:opacity-35 ${
                          item.danger
                            ? 'text-red-300 hover:bg-[#DA251D]/20'
                            : 'text-slate-200 hover:bg-[#4B5E3B]/25 hover:text-[#FFCD00]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
                            {item.checked && <Check className="w-3 h-3 text-[#FFCD00]" />}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.shortcut && (
                          <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                            {item.shortcut}
                          </span>
                        )}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <span className="text-[11px] text-slate-500 whitespace-nowrap truncate">
        {autoSaveText}
      </span>
    </div>
  );
};
