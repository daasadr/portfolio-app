'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Trash2, Pencil, Check, Palette, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getCurrentStudent } from '@/lib/directus';
import type { DreamBoardItem } from '@/types';
import { useLocale } from '@/components/LocaleProvider';
import { BOARD_RATIO, arrangeCollage, heightForWidth } from '@/lib/dreamboard';
import { BOARD_THEMES, themeById, seededUnit, type BoardTheme, type BoardThemeId } from '@/lib/dreamboard-themes';

type Corner = 'se' | 'sw' | 'ne' | 'nw';
type DragType = 'move' | `resize-${Corner}`;

interface DragState {
  itemId: string;
  type: DragType;
  pointerId: number;
  startMouseX: number;
  startMouseY: number;
  startX: number;
  startY: number;
  startW: number;
  startH: number;
}

const MIN_SIZE = 5; // % of board width
const round = (n: number) => Math.round(n * 100) / 100;

/** Natural height/width of a picture, loading it if needed. */
function loadRatio(src: string): Promise<number> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.75);
    img.onerror = () => resolve(0.75);
    img.src = src;
  });
}

const imageSrc = (item: DreamBoardItem) => `/api/asset/${item.file_id}?width=1200&quality=80&format=webp`;

// ── Chosen style: saved on the server (all devices), with this browser as a fallback ──
function useBoardTheme(studentId: string | number | null) {
  const [themeId, setThemeId] = useState<BoardThemeId | null>(null);
  const localKey = studentId != null ? `pp_board_theme_${studentId}` : null;

  useEffect(() => {
    if (!localKey) return;
    try { setThemeId(themeById(localStorage.getItem(localKey))?.id ?? null); } catch { /* storage blocked */ }
    fetch('/api/preferences', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { preferences?: { dreamboard_theme?: string | null }; available?: boolean } | null) => {
        if (d?.available && d.preferences && 'dreamboard_theme' in d.preferences) {
          setThemeId(themeById(d.preferences.dreamboard_theme)?.id ?? null);
        }
      })
      .catch(() => {});
  }, [localKey]);

  const choose = useCallback((id: BoardThemeId | null) => {
    setThemeId(id);
    if (localKey) { try { if (id) localStorage.setItem(localKey, id); else localStorage.removeItem(localKey); } catch { /* ignore */ } }
    fetch('/api/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dreamboard_theme: id }),
    }).catch(() => {});
  }, [localKey]);

  return { theme: themeById(themeId), choose };
}

// ── Decorative layer (sparkles, stars, clouds, leaves) — the same on every visit ──
function BoardOverlay({ theme }: { theme: BoardTheme }) {
  const bits = useMemo(() => Array.from({ length: theme.overlay === 'clouds' ? 9 : theme.overlay === 'leaves' ? 26 : 70 }, (_, i) => ({
    left: (seededUnit(i, 1) + 1) * 50,
    top: (seededUnit(i, 2) + 1) * 50,
    size: (seededUnit(i, 3) + 1) / 2,
    delay: ((seededUnit(i, 4) + 1) * 2).toFixed(2),
  })), [theme.overlay]);
  if (!theme.overlay) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {bits.map((b, i) => {
        const pos = { left: `${b.left}%`, top: `${b.top}%`, animationDelay: `${b.delay}s` };
        if (theme.overlay === 'sparkles') return <span key={i} className="pp-sparkle" style={{ ...pos, width: 8 + b.size * 18, height: 8 + b.size * 18 }} />;
        if (theme.overlay === 'stars') return <span key={i} className="pp-star" style={{ ...pos, width: 1 + b.size * 3, height: 1 + b.size * 3 }} />;
        if (theme.overlay === 'clouds') return <span key={i} className="pp-cloud" style={{ ...pos, width: 120 + b.size * 160, height: 40 + b.size * 50 }} />;
        return <span key={i} className="pp-leaf" style={{ ...pos, fontSize: 18 + b.size * 22, transform: `rotate(${seededUnit(i, 5) * 180}deg)` }}>🍃</span>;
      })}
    </div>
  );
}

function ThemePicker({ current, onChoose, onClose }: { current: BoardTheme | null; onChoose: (id: BoardThemeId | null) => void; onClose: () => void }) {
  const { t } = useLocale();
  const card = (active: boolean) =>
    `flex flex-col overflow-hidden rounded-xl border-2 text-left transition-all hover:-translate-y-0.5 ${active ? 'border-blue-400 ring-2 ring-blue-400/50' : 'border-gray-700 hover:border-gray-500'}`;
  return (
    <div className="absolute right-4 top-14 z-[1001] w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-gray-700 bg-gray-900 p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <p className="font-semibold text-white">{t('Styl nástěnky', 'Board style')}</p>
        <button type="button" onClick={onClose} className="text-sm text-gray-400 hover:text-white">✕</button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <button type="button" onClick={() => onChoose(null)} className={card(current === null)}>
          <div className="relative h-16" style={{ background: 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)' }}>
            <div className="absolute left-1/2 top-1/2 h-8 w-10 -translate-x-1/2 -translate-y-1/2 bg-gray-400/70 shadow" />
          </div>
          <div className="bg-gray-800 px-2.5 py-2">
            <p className="text-sm font-medium text-white">🌙 {t('Bez stylu', 'No style')}</p>
            <p className="text-[11px] leading-tight text-gray-400">{t('Původní tmavá nástěnka', 'The original dark board')}</p>
          </div>
        </button>
        {BOARD_THEMES.map(th => (
          <button key={th.id} type="button" onClick={() => onChoose(th.id)} className={card(current?.id === th.id)}>
            <div className="relative h-16 overflow-hidden" style={{ background: th.background }}>
              {th.frame && (
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    padding: `${Math.min(th.frame.top, 5)}px ${Math.min(th.frame.side, 5)}px ${Math.min(th.frame.bottom, 12)}px`,
                    background: th.frame.background, borderRadius: th.frame.radius, boxShadow: th.frame.shadow,
                    transform: `translate(-50%, -50%) rotate(${th.tilt ? -th.tilt : 0}deg)`,
                  }}>
                  <div className="h-7 w-9 bg-gradient-to-br from-sky-300 to-indigo-400" style={{ borderRadius: th.imageRadius }} />
                </div>
              )}
            </div>
            <div className="bg-gray-800 px-2.5 py-2">
              <p className="text-sm font-medium text-white">{th.emoji} {t(th.name)}</p>
              <p className="text-[11px] leading-tight text-gray-400">{t(th.description)}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function DreamBoardPage() {
  const { t, plural } = useLocale();
  const [items, setItems] = useState<DreamBoardItem[]>([]);
  const [studentId, setStudentId] = useState<string | number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [arranging, setArranging] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const itemsRef = useRef<DreamBoardItem[]>([]);
  itemsRef.current = items;
  // Natural height/width of each photo, learned when it loads — resizing keeps these proportions
  const ratios = useRef<Record<string, number>>({});
  const fixed = useRef<Set<string>>(new Set());
  const router = useRouter();
  const { theme, choose } = useBoardTheme(studentId);

  useEffect(() => {
    const load = async () => {
      const student = await getCurrentStudent();
      if (!student) { router.push('/login'); return; }
      setStudentId(student.id);
      const res = await fetch(
        `/api/directus/items/dream_board_items?filter[student_id][_eq]=${student.id}&filter[on_board][_eq]=true&sort[]=z_index`
      );
      const json = await res.json();
      setItems(json.data ?? []);
      setIsLoading(false);
    };
    load();
  }, [router]);

  const saveItem = useCallback(async (item: DreamBoardItem) => {
    try {
      const res = await fetch(`/api/directus/items/dream_board_items/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ x: round(item.x), y: round(item.y), width: round(item.width), height: round(item.height), z_index: item.z_index }),
      });
      setSaveError(!res.ok);
    } catch {
      setSaveError(true);
    }
  }, []);

  /**
   * When a photo loads, make sure its frame has the photo's own proportions — older pictures
   * were stretched by the previous board. Width and position stay; only the height is corrected.
   */
  const onImageLoad = useCallback((itemId: string, img: HTMLImageElement) => {
    if (!img.naturalWidth) return;
    const r = img.naturalHeight / img.naturalWidth;
    ratios.current[itemId] = r;
    if (fixed.current.has(itemId) || drag.current?.itemId === itemId) return;
    fixed.current.add(itemId);
    const item = itemsRef.current.find(i => i.id === itemId);
    if (!item) return;
    let width = item.width;
    let height = heightForWidth(width, img.naturalWidth, img.naturalHeight);
    if (Math.abs(height - item.height) / height < 0.03) return; // already right
    if (item.y + height > 100) { height = 100 - item.y; width = (height * BOARD_RATIO) / r; }
    const next = { ...item, width, height };
    setItems(prev => prev.map(i => (i.id === itemId ? next : i)));
    saveItem(next);
  }, [saveItem]);

  /** "Uspořádat": a tidy collage in reading order (top to bottom, left to right). */
  const arrange = async () => {
    if (items.length === 0) return;
    if (!confirm(t('Poskládat obrázky do úhledné koláže? Současné rozmístění se nahradí.', 'Arrange the pictures into a neat collage? The current layout will be replaced.'))) return;
    setArranging(true);
    const ordered = [...items].sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x - b.x : a.y - b.y));
    const rs = await Promise.all(ordered.map(async it => ratios.current[it.id] ?? (ratios.current[it.id] = await loadRatio(imageSrc(it)))));
    const spots = arrangeCollage(rs);
    const next = ordered.map((it, i) => ({ ...it, ...spots[i], z_index: i + 1 }));
    next.forEach(it => fixed.current.add(it.id));
    setItems(next);
    await Promise.all(next.map(saveItem));
    setArranging(false);
  };

  // Pointer events work for mouse, finger and pen alike
  const startDrag = (e: React.PointerEvent, itemId: string, type: DragType) => {
    if (!isEditing || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    const item = items.find(i => i.id === itemId);
    if (!item) return;
    const maxZ = Math.max(0, ...items.map(i => i.z_index));
    setItems(prev => prev.map(i => i.id === itemId ? { ...i, z_index: maxZ + 1 } : i));
    drag.current = {
      itemId, type, pointerId: e.pointerId,
      startMouseX: e.clientX, startMouseY: e.clientY,
      startX: item.x, startY: item.y, startW: item.width, startH: item.height,
    };
  };

  const onPointerMove = useCallback((e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId || !boardRef.current) return;
    e.preventDefault();
    const bw = boardRef.current.offsetWidth;
    const bh = boardRef.current.offsetHeight;
    const dx = ((e.clientX - d.startMouseX) / bw) * 100;
    const dy = ((e.clientY - d.startMouseY) / bh) * 100;
    const { itemId, type, startX, startY, startW, startH } = d;

    setItems(prev => prev.map(item => {
      if (item.id !== itemId) return item;
      if (type === 'move') {
        return {
          ...item,
          x: Math.max(0, Math.min(100 - item.width, startX + dx)),
          y: Math.max(0, Math.min(100 - item.height, startY + dy)),
        };
      }
      // Resize from a corner, keeping the photo's proportions (so it can never get squashed)
      const corner = type.slice(7) as Corner;
      const ratio = ratios.current[itemId] ?? (startH * bh) / (startW * bw);
      const grow = corner === 'se' || corner === 'ne' ? dx : -dx;
      const maxW = corner === 'se' || corner === 'ne' ? 100 - startX : startX + startW;
      const width = Math.max(MIN_SIZE, Math.min(maxW, startW + grow));
      const height = (width * bw * ratio) / bh;
      return {
        ...item,
        width,
        height,
        x: corner === 'sw' || corner === 'nw' ? startX + startW - width : startX,
        y: Math.max(0, corner === 'ne' || corner === 'nw' ? startY + startH - height : startY),
      };
    }));
  }, []);

  const onPointerUp = useCallback((e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    const item = itemsRef.current.find(i => i.id === d.itemId);
    if (item) saveItem(item); // also saves the raised z-index after a plain tap
  }, [saveItem]);

  useEffect(() => {
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  const removeFromBoard = async (id: string) => {
    await fetch(`/api/directus/items/dream_board_items/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on_board: false }),
    });
    setItems(prev => prev.filter(i => i.id !== id));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-950">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-400" />
      </div>
    );
  }

  const frame = theme?.frame;

  return (
    <div className="bg-gray-950 min-h-screen">
      <div className="sticky top-0 z-[1000] flex flex-wrap items-center gap-3 px-4 py-3 bg-gray-900/95 backdrop-blur border-b border-gray-800">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="text-white hover:bg-gray-800">
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('Zpět', 'Back')}
        </Button>
        <h1 className="text-white font-semibold">{t('Nástěnka snů', 'Dream board')}</h1>
        <span className="text-gray-400 text-sm">{items.length} {plural(items.length, ['obrázek', 'obrázky', 'obrázků'], ['picture', 'pictures'])}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPickerOpen(o => !o)}
            className="border-gray-600 text-gray-300 hover:bg-gray-800 hover:text-white"
          >
            <Palette className="h-4 w-4 mr-2" />
            {theme ? `${theme.emoji} ${t(theme.name)}` : t('Styl', 'Style')}
          </Button>
          {isEditing && (
            <Button
              size="sm"
              variant="outline"
              onClick={arrange}
              disabled={arranging || items.length === 0}
              className="border-gray-600 text-gray-300 hover:bg-gray-800 hover:text-white"
            >
              <Wand2 className="h-4 w-4 mr-2" />
              {arranging ? t('Skládám…', 'Arranging…') : t('Uspořádat', 'Arrange')}
            </Button>
          )}
          {isEditing ? (
            <Button size="sm" onClick={() => setIsEditing(false)} className="bg-green-600 hover:bg-green-700 text-white">
              <Check className="h-4 w-4 mr-2" />
              {t('Hotovo', 'Done')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsEditing(true)}
              className="border-gray-600 text-gray-300 hover:bg-gray-800 hover:text-white"
            >
              <Pencil className="h-4 w-4 mr-2" />
              {t('Upravit nástěnku', 'Edit board')}
            </Button>
          )}
        </div>
        {pickerOpen && (
          <ThemePicker current={theme} onChoose={id => { choose(id); setPickerOpen(false); }} onClose={() => setPickerOpen(false)} />
        )}
      </div>

      {isEditing && (
        <div className="bg-blue-900/40 border-b border-blue-700/50 px-4 py-2 text-blue-300 text-sm text-center">
          {t(
            'Režim úprav — obrázek přesuneš tažením (myší i prstem), velikost změníš tažením za bílé kolečko v rohu a koš ho z nástěnky odebere. „Uspořádat“ je poskládá do úhledné koláže.',
            'Edit mode — drag a picture to move it (mouse or finger), drag a white corner dot to resize it, and use the bin to remove it from the board. "Arrange" lays them out in a neat collage.',
          )}
        </div>
      )}
      {saveError && (
        <div className="bg-amber-900/50 border-b border-amber-700/50 px-4 py-2 text-amber-200 text-sm text-center">
          {t('Změnu se nepodařilo uložit. Zkontroluj připojení a zkus to znovu.', 'The change could not be saved. Check your connection and try again.')}
        </div>
      )}

      <div
        ref={boardRef}
        className="relative w-full select-none overflow-hidden"
        style={{ aspectRatio: `1 / ${BOARD_RATIO}`, background: theme?.background ?? 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)' }}
      >
        {theme && <BoardOverlay theme={theme} />}

        {items.length === 0 && (
          <div className="absolute inset-0 flex items-start justify-center pt-32 pointer-events-none">
            <div className="text-center" style={{ color: theme?.text ?? '#6b7280' }}>
              <div className="text-6xl mb-4">✨</div>
              <p className="text-xl font-light">{t('Nástěnka je prázdná', 'The board is empty')}</p>
              <p className="text-sm mt-2">{t('Přidejte obrázky ze svých snů na stránce Sny', 'Add pictures from your dreams on the Dreams page')}</p>
            </div>
          </div>
        )}

        {items.map(item => {
          const tilt = theme?.tilt ? seededUnit(item.id) * theme.tilt : 0;
          return (
            <div
              key={item.id}
              className={`absolute ${isEditing ? 'cursor-move' : ''}`}
              style={{
                left: `${item.x}%`,
                top: `${item.y}%`,
                width: `${item.width}%`,
                height: `${item.height}%`,
                zIndex: item.z_index,
                transform: tilt ? `rotate(${tilt}deg)` : undefined,
                touchAction: isEditing ? 'none' : undefined, // let a finger drag instead of scrolling the page
              }}
              onPointerDown={isEditing ? (e) => startDrag(e, item.id, 'move') : undefined}
            >
              {/* Frame is drawn around the photo, so the photo keeps its exact size and shape */}
              {frame && (
                <div
                  className="pointer-events-none absolute"
                  style={{
                    top: -frame.top, left: -frame.side, right: -frame.side, bottom: -frame.bottom,
                    background: frame.background,
                    borderRadius: frame.radius,
                    boxShadow: [frame.shadow, frame.inner].filter(Boolean).join(', '),
                  }}
                />
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageSrc(item)}
                alt=""
                className={`relative w-full h-full object-cover ${frame ? '' : 'shadow-2xl'} ${isEditing ? 'ring-1 ring-white/30' : ''}`}
                style={{ display: 'block', borderRadius: theme?.imageRadius }}
                draggable={false}
                loading={item.y < 35 ? 'eager' : 'lazy'}
                decoding="async"
                onLoad={e => onImageLoad(item.id, e.currentTarget)}
              />
              {theme?.pin && (
                <span
                  className="pointer-events-none absolute left-1/2 h-4 w-4 -translate-x-1/2 rounded-full"
                  style={{
                    top: -(frame?.top ?? 0) - 6,
                    background: `radial-gradient(circle at 35% 35%, #fff 0 15%, ${theme.pin} 30% 100%)`,
                    boxShadow: '0 3px 4px rgba(0,0,0,.4)',
                  }}
                />
              )}

              {isEditing && (
                <>
                  <button
                    className="absolute top-1 right-1 p-2 bg-black/70 rounded text-white hover:bg-black/90"
                    style={{ touchAction: 'manipulation' }}
                    onPointerDown={e => e.stopPropagation()}
                    onClick={() => removeFromBoard(item.id)}
                    title={t('Odebrat z nástěnky', 'Remove from board')}
                    aria-label={t('Odebrat z nástěnky', 'Remove from board')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>

                  {(['se', 'sw', 'ne', 'nw'] as const).map(corner => (
                    <div
                      key={corner}
                      className={`absolute h-5 w-5 rounded-full border-2 border-blue-500 bg-white shadow
                        ${corner === 'se' ? '-bottom-2 -right-2 cursor-se-resize' : ''}
                        ${corner === 'sw' ? '-bottom-2 -left-2 cursor-sw-resize' : ''}
                        ${corner === 'ne' ? '-top-2 -right-2 cursor-ne-resize' : ''}
                        ${corner === 'nw' ? '-top-2 -left-2 cursor-nw-resize' : ''}
                      `}
                      style={{ touchAction: 'none' }}
                      onPointerDown={e => startDrag(e, item.id, `resize-${corner}`)}
                    />
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
