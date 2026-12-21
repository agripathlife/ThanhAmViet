import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type ContextMenuItem =
  | {
      type: 'action';
      label: string;
      shortcut?: string;
      icon?: React.ReactNode;
      danger?: boolean;
      disabled?: boolean;
      active?: boolean;
      onClick: () => void;
    }
  | {
      type: 'separator';
    }
  | {
      type: 'colors';
      label: string;
      colors: string[];
      activeColor?: string;
      onSelect: (color: string) => void;
    };

export interface ContextMenuState {
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ menu, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const w = el?.offsetWidth || 230;
    const h = el?.offsetHeight || 260;
    const clampedX = Math.max(8, Math.min(menu.x, window.innerWidth - w - 8));
    const clampedY = Math.max(8, Math.min(menu.y, window.innerHeight - h - 8));
    setPos({ left: clampedX, top: clampedY });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return (
    <div
      ref={menuRef}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[80] min-w-[228px] max-w-[270px] rounded-lg border border-[#2D3445] bg-[#161A24] py-1.5 shadow-2xl text-xs text-slate-200 select-none"
    >
      {menu.title && (
        <div className="px-3 py-1 text-[11px] font-semibold text-amber-300 border-b border-[#232938] mb-1 truncate">
          {menu.title}
        </div>
      )}

      {menu.items.map((item, idx) => {
        if (item.type === 'separator') {
          return <div key={`sep_${idx}`} className="my-1 border-t border-[#232938]" />;
        }

        if (item.type === 'colors') {
          return (
            <div key={`clr_${idx}`} className="px-3 py-1.5 space-y-1.5">
              <span className="text-[11px] text-slate-400 block">{item.label}</span>
              <div className="flex items-center gap-1.5">
                {item.colors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      item.onSelect(c);
                      onClose();
                    }}
                    title={`Chọn màu ${c}`}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-sm transition-transform hover:scale-110 ${
                      item.activeColor === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#161A24]' : ''
                    }`}
                  />
                ))}
              </div>
            </div>
          );
        }

        return (
          <button
            key={`${item.label}_${idx}`}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              item.onClick();
              onClose();
            }}
            className={`w-full px-3 py-1.5 flex items-center justify-between gap-3 text-left transition-colors disabled:opacity-35 ${
              item.danger
                ? 'text-rose-300 hover:bg-rose-500/15'
                : item.active
                ? 'text-amber-300 bg-amber-500/10'
                : 'text-slate-200 hover:bg-[#22293A]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                {item.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
